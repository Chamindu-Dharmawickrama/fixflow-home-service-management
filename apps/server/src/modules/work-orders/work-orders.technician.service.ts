import type { WorkOrderStatus } from "@fixflow/shared";
import {
  ActivityEntityType,
  NotificationType,
  TECHNICIAN_JOB_VIEW_STATUSES,
  TECHNICIAN_JOB_VIEWS,
  type TechnicianJobDto,
  type TechnicianJobListResponse,
  type TechnicianJobView,
  type TechnicianProfileDto,
  WorkOrderUpdateKind,
} from "@fixflow/shared";

import type { AppDeps } from "../../deps.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { forbidden, notFound } from "../../lib/errors.js";
import { paginated } from "../../lib/pagination.js";
import { buildActivitySummaries } from "../activity/activity.domain.js";
import { recordActivity } from "../activity/activity.service.js";
import type { AuthContext } from "../auth/auth.types.js";
import { notifyAdmins } from "../notifications/notifications.service.js";
import {
  adminJobNotification,
  canAddUpdate,
  UPDATE_EVENT_ACTIONS,
  updateNotAllowedError,
  updateTexts,
} from "./work-orders.domain.js";
import { applyWorkOrderTransition } from "./work-orders.lifecycle.service.js";
import type {
  CreateWorkOrderUpdateInput,
  TechnicianJobsQuery,
  TransitionWorkOrderInput,
} from "./work-orders.schemas.js";
import {
  TECHNICIAN_DETAIL_SELECT,
  TECHNICIAN_LIST_SELECT,
  toTechnicianJobDto,
  toTechnicianJobListItem,
} from "./work-orders.technician.dto.js";
import { lockWorkOrder } from "./work-orders.transitions.js";

/**
 * The technician area (T28, FR-063, D-120): the jobs assigned to the signed-in technician, one job in
 * full, starting and completing it, and writing progress updates and issue reports on it.
 *
 * **Scoping always starts from the session.** Every query is narrowed to `technicianId =
 * auth.technicianId`, which comes from the session and never from the request, so a technician sees
 * and changes their own jobs only; another job is `404`, like one that does not exist. A job whose
 * technician the admin changed stops being theirs at that moment.
 */

type TechnicianAreaDeps = Pick<AppDeps, "prisma" | "clock" | "config" | "emailDispatcher">;

/** The technician id behind the session. The route guard already demanded one; this keeps types honest. */
function technicianIdOf(auth: AuthContext): string {
  if (auth.technicianId === undefined) {
    throw forbidden();
  }
  return auth.technicianId;
}

function orderFor(view: TechnicianJobView): Prisma.WorkOrderOrderByWithRelationInput[] {
  return view === "completed"
    ? [{ completedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }]
    : [{ scheduledStart: { sort: "asc", nulls: "last" } }, { id: "asc" }];
}

/**
 * `GET /technician/jobs`: one of the two lists, with how many jobs each holds. Assigned jobs are the
 * booked and started ones (soonest first); completed jobs are their history (most recent first).
 */
export async function listTechnicianJobs(
  deps: Pick<AppDeps, "prisma">,
  auth: AuthContext,
  query: TechnicianJobsQuery,
): Promise<TechnicianJobListResponse> {
  const technicianId = technicianIdOf(auth);
  const where: Prisma.WorkOrderWhereInput = {
    technicianId,
    status: { in: [...TECHNICIAN_JOB_VIEW_STATUSES[query.view]] },
  };
  const [rows, totalItems, groups] = await Promise.all([
    deps.prisma.workOrder.findMany({
      where,
      select: TECHNICIAN_LIST_SELECT,
      orderBy: orderFor(query.view),
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    deps.prisma.workOrder.count({ where }),
    deps.prisma.workOrder.groupBy({
      by: ["status"],
      where: { technicianId },
      _count: { _all: true },
    }),
  ]);
  const countOf = (status: WorkOrderStatus) =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  const counts = Object.fromEntries(
    TECHNICIAN_JOB_VIEWS.map((view) => [
      view,
      TECHNICIAN_JOB_VIEW_STATUSES[view].reduce((sum, status) => sum + countOf(status), 0),
    ]),
  ) as Record<TechnicianJobView, number>;

  return {
    ...paginated(rows.map(toTechnicianJobListItem), query, totalItems),
    meta: { counts },
  };
}

/** `GET /technician/jobs/:id`: one of their jobs in full; anyone else's is `404`. */
export async function getTechnicianJob(
  deps: Pick<AppDeps, "prisma">,
  auth: AuthContext,
  id: string,
): Promise<TechnicianJobDto> {
  const row = await deps.prisma.workOrder.findFirst({
    where: { id, technicianId: technicianIdOf(auth) },
    select: TECHNICIAN_DETAIL_SELECT,
  });
  if (row === null) {
    throw notFound();
  }
  return toTechnicianJobDto(row);
}

/**
 * `POST /technician/jobs/:id/transitions`: start or complete their job. The rules, the history, the
 * customer's notification and email are the lifecycle's own (D-24); this answers with the
 * technician's view.
 */
export async function transitionTechnicianJob(
  deps: TechnicianAreaDeps,
  auth: AuthContext,
  id: string,
  input: TransitionWorkOrderInput,
): Promise<{ job: TechnicianJobDto; startedBeforeSchedule: boolean }> {
  technicianIdOf(auth);
  const { startedBeforeSchedule } = await applyWorkOrderTransition(deps, auth, id, input);
  return { job: await getTechnicianJob(deps, auth, id), startedBeforeSchedule };
}

/**
 * `POST /technician/jobs/:id/updates`: a progress update on a job under way, or an issue report on a
 * booked job or one under way. The job's row is locked so its status cannot change between the
 * check and the write. The note is the technician's own record; the history line says only that
 * one was written (staff-only), and an issue is sent to every admin, with the technician's words,
 * because the business has to act on it. The customer is told nothing.
 */
export async function addWorkOrderUpdate(
  deps: Pick<AppDeps, "prisma">,
  auth: AuthContext,
  id: string,
  input: CreateWorkOrderUpdateInput,
): Promise<TechnicianJobDto> {
  const technicianId = technicianIdOf(auth);
  await deps.prisma.$transaction(async (tx) => {
    if (!(await lockWorkOrder(tx, id))) {
      throw notFound();
    }
    const job = await tx.workOrder.findUniqueOrThrow({
      where: { id },
      select: {
        reference: true,
        status: true,
        requestId: true,
        customerId: true,
        technicianId: true,
        serviceNameSnapshot: true,
      },
    });
    if (job.technicianId !== technicianId) {
      throw notFound();
    }
    if (!canAddUpdate(job.status, input.kind)) {
      throw updateNotAllowedError(job.status, input.kind);
    }
    const author = await tx.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { name: true },
    });

    await tx.workOrderUpdate.create({
      data: {
        workOrderId: id,
        authorUserId: auth.userId,
        kind: input.kind,
        message: input.message,
      },
    });
    await recordActivity(tx, {
      actorUserId: auth.userId,
      entityType: ActivityEntityType.WORK_ORDER,
      entityId: id,
      requestId: job.requestId,
      customerId: job.customerId,
      action: UPDATE_EVENT_ACTIONS[input.kind],
      metadata: { workOrderReference: job.reference, updateKind: input.kind },
      // Staff-only: no customer phrase, so the customer's timeline never shows it.
      ...buildActivitySummaries({
        actor: { kind: "staff", name: author.name },
        ...updateTexts({ kind: input.kind, reference: job.reference }),
      }),
    });
    if (input.kind === WorkOrderUpdateKind.ISSUE) {
      await notifyAdmins(tx, {
        type: NotificationType.JOB_ISSUE_REPORTED,
        ...adminJobNotification({
          event: "issue",
          reference: job.reference,
          serviceName: job.serviceNameSnapshot,
          technicianName: author.name,
          message: input.message,
        }),
        linkPath: `/app/jobs/${id}`,
        entity: { type: ActivityEntityType.WORK_ORDER, id },
      });
    }
  });
  return getTechnicianJob(deps, auth, id);
}

/** `GET /technician/profile`: their record as the business keeps it, their sign-in and their counts. */
export async function getTechnicianProfile(
  deps: Pick<AppDeps, "prisma">,
  auth: AuthContext,
): Promise<TechnicianProfileDto> {
  const technicianId = technicianIdOf(auth);
  const [row, groups] = await Promise.all([
    deps.prisma.technician.findUnique({
      where: { id: technicianId },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        specialties: true,
        isActive: true,
        user: { select: { email: true } },
      },
    }),
    deps.prisma.workOrder.groupBy({
      by: ["status"],
      where: { technicianId },
      _count: { _all: true },
    }),
  ]);
  if (row === null || row.user === null) {
    throw forbidden();
  }
  const countOf = (statuses: readonly WorkOrderStatus[]) =>
    groups
      .filter((group) => statuses.includes(group.status))
      .reduce((sum, group) => sum + group._count._all, 0);
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    specialties: [...row.specialties],
    isActive: row.isActive,
    signInEmail: row.user.email,
    assignedJobCount: countOf(TECHNICIAN_JOB_VIEW_STATUSES.assigned),
    completedJobCount: countOf(TECHNICIAN_JOB_VIEW_STATUSES.completed),
  };
}
