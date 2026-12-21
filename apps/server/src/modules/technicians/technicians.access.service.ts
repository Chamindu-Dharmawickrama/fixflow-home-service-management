import { ErrorCode, Role, TechnicianSignInState } from "@fixflow/shared";

import type { AppDeps } from "../../deps.js";
import { type DbClient, isUniqueViolation } from "../../lib/db.js";
import { AppError, conflict, validation } from "../../lib/errors.js";
import { hashPassword, passwordPolicyMessage } from "../../lib/password.js";
import { isAdminEmail } from "../auth/auth.domain.js";
import { demoAccountLockedError, isDemoLocked } from "../auth/auth.service.js";
import type { AuthContext } from "../auth/auth.types.js";
import { revokeUserSessions } from "../auth/session.service.js";
import { signInStateOf } from "./technicians.domain.js";
import type {
  GrantTechnicianAccessInput,
  SetTechnicianPasswordInput,
} from "./technicians.schemas.js";
import {
  actorName,
  getAdminTechnician,
  notFoundTechnician,
  recordTechnicianEvent,
} from "./technicians.service.js";

/**
 * A technician's sign-in (T28, D-120). The admin gives a technician access with an email address and
 * a temporary password; the technician then signs in on the ordinary sign-in page and lands in the
 * technician area. Nobody can register as a technician, and an address on the admin allowlist can
 * never become one (so a technician account cannot turn into an admin account).
 *
 * The password is hashed (Argon2id, D-51) before the transaction, never logged and never returned.
 * Every change writes a staff-only history line on the technician; the metadata holds no email.
 */

type AccessDeps = Pick<AppDeps, "prisma" | "clock" | "config">;

export const ADMIN_EMAIL_MESSAGE =
  "This address belongs to a business admin. Use the technician's own email address.";
export const EMAIL_IN_USE_MESSAGE =
  "Another account already uses this email address. Use a different one for the technician.";

function accessMissingError(): AppError {
  return conflict("This technician has no sign-in access yet. Give them access first.", {
    code: ErrorCode.TECHNICIAN_ACCESS_MISSING,
  });
}

/** Locks the technician's row and reads it with their sign-in, so two admins take turns. */
async function lockTechnicianWithUser(tx: DbClient, id: string) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM technicians WHERE id = ${id}::uuid FOR UPDATE`;
  if (locked.length === 0) {
    throw notFoundTechnician();
  }
  return tx.technician.findUniqueOrThrow({
    where: { id },
    select: {
      id: true,
      name: true,
      user: { select: { id: true, email: true, isActive: true } },
    },
  });
}

/**
 * `POST /admin/technicians/:id/access`: creates the technician's `TECHNICIAN` user and links it.
 *
 * - `409 TECHNICIAN_ACCESS_EXISTS` when they already have access;
 * - `422` on the email when it is an admin's address, `409 EMAIL_TAKEN` when another account has it;
 * - the password policy was checked by the schema.
 */
export async function grantTechnicianAccess(
  deps: AccessDeps,
  auth: AuthContext,
  id: string,
  body: GrantTechnicianAccessInput,
) {
  const { prisma, config } = deps;
  if (isAdminEmail(body.email, config.auth.adminEmails)) {
    throw validation({ email: ADMIN_EMAIL_MESSAGE });
  }
  const passwordHash = await hashPassword(body.password);
  const emailTaken = new AppError(409, ErrorCode.EMAIL_TAKEN, EMAIL_IN_USE_MESSAGE, {
    fieldErrors: { email: EMAIL_IN_USE_MESSAGE },
  });

  try {
    await prisma.$transaction(async (tx) => {
      const technician = await lockTechnicianWithUser(tx, id);
      if (technician.user !== null) {
        throw conflict("This technician already has sign-in access.", {
          code: ErrorCode.TECHNICIAN_ACCESS_EXISTS,
        });
      }
      const existing = await tx.user.findUnique({
        where: { email: body.email },
        select: { id: true },
      });
      if (existing !== null) {
        throw emailTaken;
      }
      const user = await tx.user.create({
        data: {
          email: body.email,
          name: technician.name,
          role: Role.TECHNICIAN,
          passwordHash,
        },
        select: { id: true },
      });
      await tx.technician.update({ where: { id }, data: { userId: user.id } });
      await recordTechnicianEvent(tx, auth, await actorName(tx, auth), technician, {
        action: "technician.access_granted",
        staff: "gave sign-in access to the technician",
        isActive: true,
      });
    });
  } catch (error) {
    // Two admins giving the same address at once: the unique email decides, and the loser is told.
    if (isUniqueViolation(error)) throw emailTaken;
    throw error;
  }
  return getAdminTechnician(deps, id);
}

/**
 * `POST /admin/technicians/:id/access/password`: a new temporary password. Every session of the
 * technician ends and any unused reset link stops working, so whoever had the old password is out.
 * A demo account's password is locked while demo mode is on (D-09).
 */
export async function setTechnicianPassword(
  deps: AccessDeps,
  auth: AuthContext,
  id: string,
  body: SetTechnicianPasswordInput,
) {
  const { prisma } = deps;
  const current = await prisma.technician.findUnique({
    where: { id },
    select: { user: { select: { email: true } } },
  });
  if (current === null) {
    throw notFoundTechnician();
  }
  if (current.user === null) {
    throw accessMissingError();
  }
  if (isDemoLocked(deps, current.user.email)) {
    throw demoAccountLockedError();
  }
  const policy = passwordPolicyMessage(body.password, { email: current.user.email });
  if (policy !== undefined) {
    throw validation({ password: policy });
  }
  const passwordHash = await hashPassword(body.password);

  await prisma.$transaction(async (tx) => {
    const technician = await lockTechnicianWithUser(tx, id);
    if (technician.user === null) {
      throw accessMissingError();
    }
    await tx.user.update({ where: { id: technician.user.id }, data: { passwordHash } });
    await tx.passwordResetToken.deleteMany({ where: { userId: technician.user.id, usedAt: null } });
    await revokeUserSessions(tx, technician.user.id);
    await recordTechnicianEvent(tx, auth, await actorName(tx, auth), technician, {
      action: "technician.password_set",
      staff: "set a new temporary password for the technician",
    });
  });
  return getAdminTechnician(deps, id);
}

/**
 * Turns a technician's sign-in off or back on. Idempotent like the technician's own active flag:
 * asking for the state it is already in changes and records nothing. Turning it off ends every
 * session at once; their jobs stay assigned (the admin reassigns them if needed). The shared demo
 * technician cannot be turned off while demo mode is on, or the next visitor could not use it.
 */
async function setAccessActive(deps: AccessDeps, auth: AuthContext, id: string, isActive: boolean) {
  await deps.prisma.$transaction(async (tx) => {
    const technician = await lockTechnicianWithUser(tx, id);
    if (technician.user === null) {
      throw accessMissingError();
    }
    if (!isActive && isDemoLocked(deps, technician.user.email)) {
      throw demoAccountLockedError();
    }
    const from = signInStateOf(technician.user);
    const to = isActive ? TechnicianSignInState.ACTIVE : TechnicianSignInState.DISABLED;
    if (from === to) {
      return;
    }
    await tx.user.update({ where: { id: technician.user.id }, data: { isActive } });
    if (!isActive) {
      await revokeUserSessions(tx, technician.user.id);
    }
    await recordTechnicianEvent(tx, auth, await actorName(tx, auth), technician, {
      action: isActive ? "technician.access_enabled" : "technician.access_disabled",
      staff: isActive
        ? "turned sign-in back on for the technician"
        : "turned sign-in off for the technician",
      isActive,
    });
  });
  return getAdminTechnician(deps, id);
}

export function disableTechnicianAccess(deps: AccessDeps, auth: AuthContext, id: string) {
  return setAccessActive(deps, auth, id, false);
}

export function enableTechnicianAccess(deps: AccessDeps, auth: AuthContext, id: string) {
  return setAccessActive(deps, auth, id, true);
}
