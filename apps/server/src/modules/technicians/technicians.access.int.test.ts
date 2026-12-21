import {
  type AdminTechnicianDto,
  type AssignableTechnicianDto,
  type AuthMeDto,
  ErrorCode,
} from "@fixflow/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { DEMO_ACCOUNTS } from "../../db/seed-data.js";
import { verifyPassword } from "../../lib/password.js";
import {
  createLocalAdmin,
  createLocalCustomer,
  signInAs,
  TEST_PASSWORD,
} from "../../test/auth-helpers.js";
import { buildTestApp, TEST_ADMIN_EMAIL } from "../../test/build-test-app.js";
import { disconnectTestPrisma, getTestPrisma, resetDatabase } from "../../test/db.js";
import { createBusinessSettings, createTechnician } from "../../test/fixtures.js";
import { api, bodyOf, expectApiError } from "../../test/http.js";

/**
 * A technician's sign-in (T28, D-120): the admin gives it, sets a new temporary password, turns it
 * off and on, and the technician signs in with it on the ordinary sign-in endpoint and lands in the
 * technician area. Every refusal leaves the technician and their account as they were.
 */

const prisma = getTestPrisma();

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await disconnectTestPrisma();
});

const BASE = "/api/v1/admin/technicians";
const CUSTOMER_EMAIL = "alex.morgan@example.test";
const MISSING_ID = "0b6c1e0e-6f1a-4b0e-9f1d-2d9d3a7c9a11";
const SIGN_IN = "casey.brooks@coolbreeze.test";
const TEMPORARY = "amber kettle walks north";
const NEWER = "silver harbour sleeps late";

async function world(options: Parameters<typeof buildTestApp>[0] = {}) {
  await createBusinessSettings(prisma, { timeZone: "America/New_York" });
  const test = buildTestApp({ prisma, ...options });
  const admin = await createLocalAdmin(prisma);
  await createLocalCustomer(prisma, { email: CUSTOMER_EMAIL, name: "Alex Morgan" });
  const casey = await createTechnician(
    prisma,
    { name: "Casey Brooks", email: "casey@coolbreeze.test" },
    { signIn: "none" },
  );
  return {
    ...test,
    casey,
    client: api(test.app),
    adminCookie: await signInAs(test.app, admin.email),
    customerCookie: await signInAs(test.app, CUSTOMER_EMAIL),
  };
}

type World = Awaited<ReturnType<typeof world>>;

const grant = (w: World, id: string, body: object, cookie = w.adminCookie) =>
  w.client.post(`${BASE}/${id}/access`, { cookie }).send(body);
const setPassword = (w: World, id: string, body: object, cookie = w.adminCookie) =>
  w.client.post(`${BASE}/${id}/access/password`, { cookie }).send(body);
const disable = (w: World, id: string, cookie = w.adminCookie) =>
  w.client.post(`${BASE}/${id}/access/disable`, { cookie });
const enable = (w: World, id: string, cookie = w.adminCookie) =>
  w.client.post(`${BASE}/${id}/access/enable`, { cookie });
const login = (w: World, email: string, password: string) =>
  w.client.post("/api/v1/auth/login").send({ email, password });

/** What a refusal must leave alone: the technician's link, their account and its history. */
async function snapshot(w: World) {
  const technician = await prisma.technician.findUniqueOrThrow({ where: { id: w.casey.id } });
  return {
    userId: technician.userId,
    users: await prisma.user.count(),
    events: await prisma.activityEvent.count({ where: { entityType: "TECHNICIAN" } }),
  };
}

describe("POST /admin/technicians/:id/access", () => {
  it("creates a TECHNICIAN account linked to the record, and records who did it", async () => {
    const w = await world();
    const response = await grant(w, w.casey.id, {
      email: ` ${SIGN_IN.toUpperCase()} `,
      password: TEMPORARY,
    });

    expect(response.status).toBe(201);
    const dto = bodyOf<{ data: AdminTechnicianDto }>(response).data;
    expect(dto.signIn).toBe("ACTIVE");
    expect(dto.access).toEqual({
      email: SIGN_IN,
      isActive: true,
      lastSignInAt: null,
      createdAt: expect.any(String) as unknown,
    });
    expect(dto.availableActions).toEqual(["EDIT", "DEACTIVATE", "SET_PASSWORD", "DISABLE_ACCESS"]);
    expect(JSON.stringify(response.body)).not.toContain(TEMPORARY);
    expect(JSON.stringify(response.body)).not.toContain("argon2");

    const user = await prisma.user.findUniqueOrThrow({
      where: { email: SIGN_IN },
      include: { technician: true },
    });
    expect(user).toMatchObject({ role: "TECHNICIAN", name: "Casey Brooks", isActive: true });
    expect(user.technician?.id).toBe(w.casey.id);
    expect(await verifyPassword(TEMPORARY, user.passwordHash ?? "")).toBe(true);

    const [event] = await prisma.activityEvent.findMany({
      where: { entityType: "TECHNICIAN", entityId: w.casey.id },
    });
    expect(event?.action).toBe("technician.access_granted");
    expect(event?.publicSummary).toBeNull();
    expect(JSON.stringify(event?.metadata)).not.toContain(SIGN_IN);
  });

  it("lets the technician sign in and lands them in the technician area", async () => {
    const w = await world();
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    const signedIn = await login(w, SIGN_IN, TEMPORARY);
    expect(signedIn.status).toBe(200);

    const cookie = await signInAs(w.app, SIGN_IN, TEMPORARY);
    const me = await w.client.get("/api/v1/auth/me", { cookie });
    expect(me.status).toBe(200);
    const body = bodyOf<{ data: AuthMeDto }>(me).data;
    expect(body.user.role).toBe("TECHNICIAN");
    expect(body.technician).toEqual({ id: w.casey.id, name: "Casey Brooks" });
    expect(body).not.toHaveProperty("customer");

    // The technician area is theirs; the admin's and the customer's are not.
    expect((await w.client.get("/api/v1/technician/profile", { cookie })).status).toBe(200);
    expectApiError(await w.client.get(BASE, { cookie }), {
      status: 403,
      code: ErrorCode.FORBIDDEN,
    });
    expectApiError(await w.client.get("/api/v1/customers/me", { cookie }), {
      status: 403,
      code: ErrorCode.FORBIDDEN,
    });
    // And their notifications.
    expect((await w.client.get("/api/v1/notifications/me", { cookie })).status).toBe(200);
  });

  it("refuses a second access with 409, leaving the first", async () => {
    const w = await world();
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    const before = await snapshot(w);
    expectApiError(
      await grant(w, w.casey.id, { email: "other@coolbreeze.test", password: NEWER }),
      {
        status: 409,
        code: ErrorCode.TECHNICIAN_ACCESS_EXISTS,
      },
    );
    expect(await snapshot(w)).toEqual(before);
  });

  it("refuses an address another account has (409), and an admin's (422), creating nothing", async () => {
    const w = await world();
    const before = await snapshot(w);

    const taken = expectApiError(
      await grant(w, w.casey.id, { email: CUSTOMER_EMAIL, password: TEMPORARY }),
      {
        status: 409,
        code: ErrorCode.EMAIL_TAKEN,
      },
    );
    expect(taken.fieldErrors?.email).toMatch(/Another account already uses/);

    const admin = expectApiError(
      await grant(w, w.casey.id, { email: TEST_ADMIN_EMAIL, password: TEMPORARY }),
      { status: 422, code: ErrorCode.VALIDATION_ERROR },
    );
    expect(admin.fieldErrors?.email).toMatch(/business admin/);
    expect(await snapshot(w)).toEqual(before);
  });

  it("applies the password policy, checked against the email (422)", async () => {
    const w = await world();
    const before = await snapshot(w);
    for (const password of ["short", "password123", SIGN_IN]) {
      const error = expectApiError(await grant(w, w.casey.id, { email: SIGN_IN, password }), {
        status: 422,
        code: ErrorCode.VALIDATION_ERROR,
      });
      expect(error.fieldErrors?.password, password).toBeDefined();
    }
    expectApiError(
      await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY, role: "BUSINESS_ADMIN" }),
      {
        status: 422,
        code: ErrorCode.VALIDATION_ERROR,
      },
    );
    expect(await snapshot(w)).toEqual(before);
  });

  it("is for the admin only: 401 for a visitor, 403 for a customer, 404 for no such technician", async () => {
    const w = await world();
    expectApiError(await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY }, ""), {
      status: 401,
      code: ErrorCode.UNAUTHENTICATED,
    });
    expectApiError(
      await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY }, w.customerCookie),
      { status: 403, code: ErrorCode.FORBIDDEN },
    );
    expectApiError(await grant(w, MISSING_ID, { email: SIGN_IN, password: TEMPORARY }), {
      status: 404,
      code: ErrorCode.NOT_FOUND,
    });
    expect(await prisma.user.count({ where: { role: "TECHNICIAN" } })).toBe(0);
  });
});

describe("a technician who can sign in is the only kind that can be given jobs (D-120)", () => {
  it("lists them as assignable once they have access, and not while it is off", async () => {
    const w = await world();
    const assignable = async () =>
      bodyOf<{ data: AssignableTechnicianDto[] }>(
        await w.client.get(`${BASE}/assignable`, { cookie: w.adminCookie }),
      ).data.map((technician) => technician.id);

    expect(await assignable()).toEqual([]);
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    expect(await assignable()).toEqual([w.casey.id]);
    await disable(w, w.casey.id);
    expect(await assignable()).toEqual([]);
    await enable(w, w.casey.id);
    expect(await assignable()).toEqual([w.casey.id]);
  });
});

describe("POST /admin/technicians/:id/access/password", () => {
  it("replaces the password and signs the technician out everywhere", async () => {
    const w = await world();
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    const cookie = await signInAs(w.app, SIGN_IN, TEMPORARY);

    const response = await setPassword(w, w.casey.id, { password: NEWER });
    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain(NEWER);

    expectApiError(await w.client.get("/api/v1/technician/profile", { cookie }), {
      status: 401,
      code: ErrorCode.UNAUTHENTICATED,
    });
    expectApiError(await login(w, SIGN_IN, TEMPORARY), {
      status: 401,
      code: ErrorCode.INVALID_CREDENTIALS,
    });
    expect((await login(w, SIGN_IN, NEWER)).status).toBe(200);
    const actions = (
      await prisma.activityEvent.findMany({
        where: { entityType: "TECHNICIAN", entityId: w.casey.id },
        orderBy: { createdAt: "asc" },
      })
    ).map((event) => event.action);
    expect(actions).toEqual(["technician.access_granted", "technician.password_set"]);
  });

  it("refuses a technician with no access (409) and a weak password (422), changing nothing", async () => {
    const w = await world();
    expectApiError(await setPassword(w, w.casey.id, { password: NEWER }), {
      status: 409,
      code: ErrorCode.TECHNICIAN_ACCESS_MISSING,
    });
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    expectApiError(await setPassword(w, w.casey.id, { password: "short" }), {
      status: 422,
      code: ErrorCode.VALIDATION_ERROR,
    });
    expect((await login(w, SIGN_IN, TEMPORARY)).status).toBe(200);
  });
});

describe("POST /admin/technicians/:id/access/disable and /enable", () => {
  it("turns sign-in off (ending every session) and back on, idempotently", async () => {
    const w = await world();
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    const cookie = await signInAs(w.app, SIGN_IN, TEMPORARY);

    const off = await disable(w, w.casey.id);
    expect(off.status).toBe(200);
    expect(bodyOf<{ data: AdminTechnicianDto }>(off).data.signIn).toBe("DISABLED");
    expectApiError(await w.client.get("/api/v1/technician/profile", { cookie }), {
      status: 401,
      code: ErrorCode.UNAUTHENTICATED,
    });
    expectApiError(await login(w, SIGN_IN, TEMPORARY), {
      status: 403,
      code: ErrorCode.ACCOUNT_DISABLED,
    });

    // Asking again changes and records nothing.
    const events = await prisma.activityEvent.count();
    expect((await disable(w, w.casey.id)).status).toBe(200);
    expect(await prisma.activityEvent.count()).toBe(events);

    const on = await enable(w, w.casey.id);
    expect(bodyOf<{ data: AdminTechnicianDto }>(on).data.signIn).toBe("ACTIVE");
    expect((await login(w, SIGN_IN, TEMPORARY)).status).toBe(200);
  });

  it("refuses a technician with no access (409)", async () => {
    const w = await world();
    expectApiError(await disable(w, w.casey.id), {
      status: 409,
      code: ErrorCode.TECHNICIAN_ACCESS_MISSING,
    });
    expectApiError(await enable(w, w.casey.id), {
      status: 409,
      code: ErrorCode.TECHNICIAN_ACCESS_MISSING,
    });
  });
});

describe("the demo technician while demo mode is on (D-09)", () => {
  it("cannot have a new password or be turned off, so the next visitor can still use it", async () => {
    const w = await world({ env: { DEMO_MODE: "true" } });
    const demo = DEMO_ACCOUNTS.find((account) => account.role === "TECHNICIAN");
    if (demo === undefined) throw new Error("No demo technician account.");
    await grant(w, w.casey.id, { email: demo.email, password: TEMPORARY });

    expectApiError(await setPassword(w, w.casey.id, { password: NEWER }), {
      status: 403,
      code: ErrorCode.DEMO_ACCOUNT_LOCKED,
    });
    expectApiError(await disable(w, w.casey.id), {
      status: 403,
      code: ErrorCode.DEMO_ACCOUNT_LOCKED,
    });
    expect((await login(w, demo.email, TEMPORARY)).status).toBe(200);
  });
});

describe("a technician account without a technician record", () => {
  it("has no access to anything (403 on /auth/me and the technician area)", async () => {
    const w = await world();
    await grant(w, w.casey.id, { email: SIGN_IN, password: TEMPORARY });
    const cookie = await signInAs(w.app, SIGN_IN, TEMPORARY);
    await prisma.technician.update({ where: { id: w.casey.id }, data: { userId: null } });

    expectApiError(await w.client.get("/api/v1/auth/me", { cookie }), {
      status: 403,
      code: ErrorCode.FORBIDDEN,
    });
    expectApiError(await w.client.get("/api/v1/technician/jobs", { cookie }), {
      status: 403,
      code: ErrorCode.FORBIDDEN,
    });
    expect(TEST_PASSWORD).not.toBe(TEMPORARY);
  });
});
