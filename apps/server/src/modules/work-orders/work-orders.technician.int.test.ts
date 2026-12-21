import {
  type AdminWorkOrderDto,
  type CustomerWorkOrderDto,
  ErrorCode,
  type TechnicianJobDto,
  type TechnicianJobListResponse,
  type TechnicianProfileDto,
  WorkOrderStatus,
} from "@fixflow/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { disconnectTestPrisma, getTestPrisma, resetDatabase } from "../../test/db.js";
import { createTechnician, FIXTURE_SERVICE_CATEGORY } from "../../test/fixtures.js";
import { bodyOf, expectApiError } from "../../test/http.js";
import { dataOf } from "../../test/quotation-world.js";
import {
  ADMIN_WORK_ORDERS,
  at,
  completeAsTechnician,
  insertJob,
  newJob,
  schedule,
  scheduleBody,
  scheduleRequest,
  startAsTechnician,
  TECHNICIAN_JOBS,
  technicianTransition,
  TEST_COMPLETION_NOTE,
  type WorkOrderWorld,
  workOrderWorld,
} from "../../test/work-order-world.js";

/**
 * The technician area (T28, FR-063, D-120): a technician reads only the jobs assigned to them, starts
 * and completes them (the admin cannot), writes progress updates and issue reports that stay with
 * the business, and is told when the business gives them a job or takes one away. Every refusal
 * leaves the job as it was.
 */

const prisma = getTestPrisma();

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await disconnectTestPrisma();
});

const S = WorkOrderStatus;
const DAY = "2026-03-03";
const PROGRESS = "Old capacitor removed; waiting for the system to settle.";
const ISSUE = "INTERNAL-ISSUE: the replacement part is the wrong size.";

/** A job scheduled with Jordan for 10:00 to 12:00 on 3 March, the real way. */
async function jordansJob(w: WorkOrderWorld, owner: "alex" | "priya" = "alex") {
  const job = await newJob(w, owner);
  return schedule(w, job, w.jordan.id, at(DAY, "10:00"), at(DAY, "12:00"));
}

const read = (w: WorkOrderWorld, id: string, cookie = w.jordanCookie) =>
  w.client.get(`${TECHNICIAN_JOBS}/${id}`, { cookie });
const list = (w: WorkOrderWorld, query = "", cookie = w.jordanCookie) =>
  w.client.get(`${TECHNICIAN_JOBS}${query}`, { cookie });
const update = (w: WorkOrderWorld, id: string, body: object, cookie = w.jordanCookie) =>
  w.client.post(`${TECHNICIAN_JOBS}/${id}/updates`, { cookie }).send(body);

async function stored(id: string) {
  const row = await prisma.workOrder.findUniqueOrThrow({ where: { id } });
  return {
    status: row.status,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    completionNote: row.completionNote,
    updatedAt: row.updatedAt.toISOString(),
    updates: await prisma.workOrderUpdate.count({ where: { workOrderId: id } }),
    events: await prisma.activityEvent.count({ where: { entityId: id } }),
  };
}

describe("who may use the technician area", () => {
  it("is for technicians: 401 for a visitor, 403 for an admin and a customer", async () => {
    const w = await workOrderWorld(prisma);
    for (const path of [TECHNICIAN_JOBS, "/api/v1/technician/profile"]) {
      expectApiError(await w.client.get(path), { status: 401, code: ErrorCode.UNAUTHENTICATED });
      expectApiError(await w.client.get(path, { cookie: w.adminCookie }), {
        status: 403,
        code: ErrorCode.FORBIDDEN,
      });
      expectApiError(await w.client.get(path, { cookie: w.alexCookie }), {
        status: 403,
        code: ErrorCode.FORBIDDEN,
      });
    }
  });

  it("keeps the admin and customer areas closed to a technician", async () => {
    const w = await workOrderWorld(prisma);
    expectApiError(await w.client.get(ADMIN_WORK_ORDERS, { cookie: w.jordanCookie }), {
      status: 403,
      code: ErrorCode.FORBIDDEN,
    });
    expectApiError(await w.client.get("/api/v1/work-orders/me", { cookie: w.jordanCookie }), {
      status: 403,
      code: ErrorCode.FORBIDDEN,
    });
  });
});

describe("GET /technician/jobs and /technician/jobs/:id", () => {
  it("lists their own assigned and completed jobs, with the counts, and nobody else's", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const done = await insertJob(w, {
      status: S.COMPLETED,
      technicianId: w.jordan.id,
      start: at(DAY, "13:00"),
      end: at(DAY, "14:00"),
    });
    await insertJob(w, {
      status: S.SCHEDULED,
      technicianId: w.sam.id,
      start: at(DAY, "10:00"),
      end: at(DAY, "12:00"),
    });

    const assigned = bodyOf<TechnicianJobListResponse>(await list(w));
    expect(assigned.data.map((job) => job.id)).toEqual([booked.id]);
    expect(assigned.meta.counts).toEqual({ assigned: 1, completed: 1 });
    expect(assigned.data[0]).toMatchObject({
      reference: booked.reference,
      status: "SCHEDULED",
      customerName: "Alex Morgan",
      issueCount: 0,
    });

    const completed = bodyOf<TechnicianJobListResponse>(await list(w, "?view=completed"));
    expect(completed.data.map((job) => job.id)).toEqual([done.id]);

    expectApiError(await list(w, "?view=everything"), {
      status: 422,
      code: ErrorCode.VALIDATION_ERROR,
    });
  });

  it("reads their job with what they need on site, and no money or customer email", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const response = await read(w, booked.id);
    expect(response.status).toBe(200);
    const job = dataOf<TechnicianJobDto>(response);
    expect(job).toMatchObject({
      id: booked.id,
      status: "SCHEDULED",
      customer: { name: "Alex Morgan" },
      availableActions: ["START", "REPORT_ISSUE"],
      updates: [],
    });
    expect(job.agreedWork.length).toBeGreaterThan(0);
    expect(job.address.line1).not.toBe("");
    const text = JSON.stringify(response.body);
    expect(text).not.toContain("alex.morgan@example.test");
    expect(text).not.toContain("totalAmount");
    expect(text).not.toContain("unitPrice");
  });

  it("answers 404 for another technician's job, a missing one, and 422 for a bad id", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    expectApiError(await read(w, booked.id, w.samCookie), {
      status: 404,
      code: ErrorCode.NOT_FOUND,
    });
    expectApiError(await read(w, "0b6c1e0e-6f1a-4b0e-9f1d-2d9d3a7c9a11"), {
      status: 404,
      code: ErrorCode.NOT_FOUND,
    });
    expectApiError(await read(w, "not-an-id"), { status: 422, code: ErrorCode.VALIDATION_ERROR });
  });

  it("stops showing a job the moment it is given to someone else", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    await schedule(w, booked, w.sam.id, at(DAY, "10:00"), at(DAY, "12:00"), {
      reason: "Jordan is off sick today.",
    });
    expectApiError(await read(w, booked.id), { status: 404, code: ErrorCode.NOT_FOUND });
    expect((await read(w, booked.id, w.samCookie)).status).toBe(200);
  });
});

describe("starting and completing are the technician's (D-120)", () => {
  it("lets the technician start and complete their job; the customer and the admins are told", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);

    const started = await startAsTechnician(w, booked.id);
    expect(dataOf<TechnicianJobDto>(started).status).toBe("IN_PROGRESS");
    expect(
      bodyOf<{ meta: { startedBeforeSchedule: boolean } }>(started).meta.startedBeforeSchedule,
    ).toBe(true);

    const completed = await completeAsTechnician(w, booked.id, {
      internalNote: "Needs a new pad.",
    });
    const job = dataOf<TechnicianJobDto>(completed);
    expect(job).toMatchObject({
      status: "COMPLETED",
      completionNote: TEST_COMPLETION_NOTE,
      internalCompletionNote: "Needs a new pad.",
      availableActions: [],
    });

    // The history names the technician as the one who acted.
    const events = await prisma.activityEvent.findMany({
      where: {
        entityId: booked.id,
        action: { in: ["work_order.started", "work_order.completed"] },
      },
      orderBy: { createdAt: "asc" },
      select: { actorUserId: true, summary: true },
    });
    expect(events.map((event) => event.actorUserId)).toEqual([w.jordan.userId, w.jordan.userId]);
    expect(events[0]?.summary).toMatch(/^Jordan Lee started job/);

    // The customer is told it is complete; every admin is told it is ready to invoice.
    await w.deps.emailDispatcher.idle();
    const notices = await prisma.notification.findMany({
      where: { type: "JOB_COMPLETED" },
      select: { recipientUserId: true, title: true, linkPath: true },
    });
    expect(notices).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          recipientUserId: w.alex.user.id,
          linkPath: `/portal/jobs/${booked.id}`,
        }),
        expect.objectContaining({
          recipientUserId: w.admin.id,
          title: `${booked.reference} was completed`,
          linkPath: `/app/jobs/${booked.id}`,
        }),
      ]),
    );
    // And the job is ready to invoice for the admin.
    const admin = dataOf<AdminWorkOrderDto>(
      await w.client.get(`${ADMIN_WORK_ORDERS}/${booked.id}`, { cookie: w.adminCookie }),
    );
    expect(admin.availableActions).toEqual(["CREATE_INVOICE"]);
  });

  it("refuses the admin's start and completion with 403, leaving the job as it was", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const before = await stored(booked.id);
    const transition = (body: object) =>
      w.client
        .post(`${ADMIN_WORK_ORDERS}/${booked.id}/transitions`, { cookie: w.adminCookie })
        .send(body);

    expectApiError(await transition({ action: "START", expectedStatus: S.SCHEDULED }), {
      status: 403,
      code: ErrorCode.TECHNICIAN_ONLY_ACTION,
    });
    await prisma.workOrder.update({ where: { id: booked.id }, data: { status: S.IN_PROGRESS } });
    const during = await stored(booked.id);
    expectApiError(
      await transition({
        action: "COMPLETE",
        expectedStatus: S.IN_PROGRESS,
        completionNote: TEST_COMPLETION_NOTE,
      }),
      { status: 403, code: ErrorCode.TECHNICIAN_ONLY_ACTION },
    );
    expect(await stored(booked.id)).toEqual(during);
    expect(before.status).toBe("SCHEDULED");

    const admin = dataOf<AdminWorkOrderDto>(
      await w.client.get(`${ADMIN_WORK_ORDERS}/${booked.id}`, { cookie: w.adminCookie }),
    );
    expect(admin.availableActions).not.toContain("COMPLETE");
    expect(admin.availableActions).not.toContain("START");
  });

  it("refuses another technician (404), a stale screen (409) and a wrong step (409)", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const before = await stored(booked.id);

    expectApiError(
      await technicianTransition(
        w,
        booked.id,
        { action: "START", expectedStatus: S.SCHEDULED },
        w.samCookie,
      ),
      { status: 404, code: ErrorCode.NOT_FOUND },
    );
    expectApiError(
      await technicianTransition(w, booked.id, { action: "START", expectedStatus: S.IN_PROGRESS }),
      { status: 409, code: ErrorCode.STALE_STATE },
    );
    expectApiError(
      await technicianTransition(w, booked.id, {
        action: "COMPLETE",
        expectedStatus: S.SCHEDULED,
        completionNote: TEST_COMPLETION_NOTE,
      }),
      { status: 409, code: ErrorCode.INVALID_STATE_TRANSITION },
    );
    expect(await stored(booked.id)).toEqual(before);
  });

  it("refuses the admin's own actions from a technician (422), whatever they send", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const before = await stored(booked.id);
    for (const body of [
      { action: "CANCEL", expectedStatus: S.SCHEDULED, reason: "I do not want this job." },
      { action: "MARK_NEEDS_RESCHEDULING", expectedStatus: S.SCHEDULED, reason: "Busy that day." },
      { action: "START", expectedStatus: S.SCHEDULED, status: "COMPLETED" },
    ]) {
      expectApiError(await technicianTransition(w, booked.id, body), {
        status: 422,
        code: ErrorCode.VALIDATION_ERROR,
      });
    }
    expect(await stored(booked.id)).toEqual(before);
  });
});

describe("POST /technician/jobs/:id/updates", () => {
  it("takes an issue on a booked job and tells every admin, with the technician's words", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const response = await update(w, booked.id, { kind: "ISSUE", message: `  ${ISSUE}  ` });
    expect(response.status).toBe(201);
    const job = dataOf<TechnicianJobDto>(response);
    expect(job.updates).toEqual([
      {
        id: expect.any(String) as unknown,
        kind: "ISSUE",
        message: ISSUE,
        author: { name: "Jordan Lee" },
        createdAt: expect.any(String) as unknown,
      },
    ]);
    const [notice] = await prisma.notification.findMany({
      where: { type: "JOB_ISSUE_REPORTED" },
      select: { recipientUserId: true, title: true, message: true, linkPath: true },
    });
    expect(notice).toMatchObject({
      recipientUserId: w.admin.id,
      title: `Issue reported on ${booked.reference}`,
      linkPath: `/app/jobs/${booked.id}`,
    });
    expect(notice?.message).toContain("the replacement part is the wrong size");

    // The admin reads it on the job, with the count.
    const admin = dataOf<AdminWorkOrderDto>(
      await w.client.get(`${ADMIN_WORK_ORDERS}/${booked.id}`, { cookie: w.adminCookie }),
    );
    expect(admin.issueCount).toBe(1);
    expect(admin.updates.map((entry) => entry.message)).toEqual([ISSUE]);
  });

  it("takes progress only once the job is under way", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const before = await stored(booked.id);
    expectApiError(await update(w, booked.id, { kind: "PROGRESS", message: PROGRESS }), {
      status: 409,
      code: ErrorCode.INVALID_STATE_TRANSITION,
    });
    expect(await stored(booked.id)).toEqual(before);

    await startAsTechnician(w, booked.id);
    expect((await update(w, booked.id, { kind: "PROGRESS", message: PROGRESS })).status).toBe(201);
    // A progress update tells nobody: it is on the job for whoever looks.
    expect(await prisma.notification.count({ where: { type: "JOB_ISSUE_REPORTED" } })).toBe(0);
  });

  it("keeps every update away from the customer", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    await update(w, booked.id, { kind: "ISSUE", message: ISSUE });
    await startAsTechnician(w, booked.id);
    await update(w, booked.id, { kind: "PROGRESS", message: PROGRESS });

    const response = await w.client.get(`/api/v1/work-orders/${booked.id}`, {
      cookie: w.alexCookie,
    });
    expect(response.status).toBe(200);
    const text = JSON.stringify(dataOf<CustomerWorkOrderDto>(response));
    expect(text).not.toContain("INTERNAL-ISSUE");
    expect(text).not.toContain("capacitor removed");
    expect(text).not.toContain("progress update");
    expect(text).not.toContain("reported an issue");
    const customerNotices = await prisma.notification.findMany({
      where: { recipientUserId: w.alex.user.id },
      select: { message: true },
    });
    expect(JSON.stringify(customerNotices)).not.toContain("INTERNAL-ISSUE");
  });

  it("refuses another technician (404), a finished job (409) and a bad note (422)", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    expectApiError(await update(w, booked.id, { kind: "ISSUE", message: ISSUE }, w.samCookie), {
      status: 404,
      code: ErrorCode.NOT_FOUND,
    });
    for (const body of [
      { kind: "ISSUE", message: "x" },
      { kind: "ISSUE", message: "y".repeat(1001) },
      { kind: "NOTE", message: ISSUE },
      { kind: "ISSUE", message: ISSUE, visibility: "CUSTOMER_VISIBLE" },
    ]) {
      expectApiError(await update(w, booked.id, body), {
        status: 422,
        code: ErrorCode.VALIDATION_ERROR,
      });
    }
    await startAsTechnician(w, booked.id);
    await completeAsTechnician(w, booked.id);
    expectApiError(await update(w, booked.id, { kind: "ISSUE", message: ISSUE }), {
      status: 409,
      code: ErrorCode.INVALID_STATE_TRANSITION,
    });
    expect(await prisma.workOrderUpdate.count()).toBe(0);
  });
});

describe("scheduling and the technician (D-120)", () => {
  it("refuses a technician who cannot sign in (422 TECHNICIAN_NO_ACCESS), booking nothing", async () => {
    const w = await workOrderWorld(prisma);
    const noAccess = await createTechnician(prisma, { name: "Nadia Noaccess" }, { signIn: "none" });
    const off = await createTechnician(prisma, { name: "Otto Off" }, { signIn: "disabled" });
    const job = await newJob(w);
    for (const technician of [noAccess, off]) {
      const error = expectApiError(
        await scheduleRequest(
          w,
          job.id,
          scheduleBody(job, technician.id, at(DAY, "10:00"), at(DAY, "12:00")),
        ),
        { status: 422, code: ErrorCode.TECHNICIAN_NO_ACCESS },
      );
      expect(error.fieldErrors?.technicianId).toMatch(/cannot sign in/);
    }
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: job.id } })).status).toBe(
      "PENDING_SCHEDULING",
    );
  });

  it("tells the technician about a new job, a new time, and a job taken away", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const noticesOf = (userId: string | null) =>
      prisma.notification.findMany({
        where: { recipientUserId: userId ?? "" },
        orderBy: { createdAt: "asc" },
        select: { type: true, title: true, linkPath: true },
      });

    expect(await noticesOf(w.jordan.userId)).toEqual([
      {
        type: "JOB_ASSIGNED",
        title: `New job ${booked.reference}`,
        linkPath: `/technician/jobs/${booked.id}`,
      },
    ]);

    await schedule(w, booked, w.jordan.id, at(DAY, "13:00"), at(DAY, "15:00"), {
      reason: "The customer asked for the afternoon.",
    });
    expect((await noticesOf(w.jordan.userId)).map((notice) => notice.type)).toEqual([
      "JOB_ASSIGNED",
      "JOB_RESCHEDULED",
    ]);

    const moved = dataOf<AdminWorkOrderDto>(
      await w.client.get(`${ADMIN_WORK_ORDERS}/${booked.id}`, { cookie: w.adminCookie }),
    );
    await schedule(w, moved, w.sam.id, at(DAY, "13:00"), at(DAY, "15:00"), {
      reason: "Jordan is off sick today.",
    });
    const jordans = await noticesOf(w.jordan.userId);
    expect(jordans.at(-1)).toEqual({
      type: "JOB_UNASSIGNED",
      title: `${booked.reference} was given to someone else`,
      linkPath: "/technician",
    });
    expect((await noticesOf(w.sam.userId)).map((notice) => notice.type)).toEqual(["JOB_ASSIGNED"]);
  });

  it("tells the technician when the business cancels their booked job", async () => {
    const w = await workOrderWorld(prisma);
    const booked = await jordansJob(w);
    const response = await w.client
      .post(`${ADMIN_WORK_ORDERS}/${booked.id}/transitions`, { cookie: w.adminCookie })
      .send({
        action: "CANCEL",
        expectedStatus: S.SCHEDULED,
        reason: "INTERNAL: duplicate booking.",
      });
    expect(response.status).toBe(200);
    const [notice] = await prisma.notification.findMany({
      where: { recipientUserId: w.jordan.userId ?? "", type: "JOB_CANCELLED" },
      select: { title: true, message: true },
    });
    expect(notice?.title).toBe(`${booked.reference} was cancelled`);
    // The admin's reason stays with the admin.
    expect(notice?.message).not.toContain("INTERNAL");
    // The technician can still open it, read-only.
    const job = dataOf<TechnicianJobDto>(await read(w, booked.id));
    expect(job.status).toBe("CANCELLED");
    expect(job.availableActions).toEqual([]);
  });
});

describe("GET /technician/profile", () => {
  it("shows their record, their sign-in email and their counts, and no internal notes", async () => {
    const w = await workOrderWorld(prisma);
    await jordansJob(w);
    await insertJob(w, {
      status: S.COMPLETED,
      technicianId: w.jordan.id,
      start: at(DAY, "13:00"),
      end: at(DAY, "14:00"),
    });
    const response = await w.client.get("/api/v1/technician/profile", { cookie: w.jordanCookie });
    expect(response.status).toBe(200);
    expect(dataOf<TechnicianProfileDto>(response)).toEqual({
      id: w.jordan.id,
      name: "Jordan Lee",
      phone: "(212) 555-0151",
      email: "jordan.lee@coolbreeze.test",
      specialties: [FIXTURE_SERVICE_CATEGORY],
      isActive: true,
      signInEmail: "jordan@tech.example.test",
      assignedJobCount: 1,
      completedJobCount: 1,
    });
    expect(JSON.stringify(response.body)).not.toContain("Larkspur");
  });
});
