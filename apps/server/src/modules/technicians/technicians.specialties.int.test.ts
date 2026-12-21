import {
  type AdminTechnicianDto,
  type AdminWorkOrderDto,
  type AssignableTechniciansResponse,
  type CalendarDto,
  ErrorCode,
  WorkOrderStatus,
} from "@fixflow/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createLocalTechnician } from "../../test/auth-helpers.js";
import { disconnectTestPrisma, getTestPrisma, resetDatabase } from "../../test/db.js";
import { createService, createTechnician } from "../../test/fixtures.js";
import { bodyOf, expectApiError } from "../../test/http.js";
import { dataOf, makeRequest } from "../../test/quotation-world.js";
import {
  ADMIN_WORK_ORDERS,
  at,
  insertJob,
  newJob,
  schedule,
  scheduleBody,
  scheduleRequest,
  type WorkOrderWorld,
  workOrderWorld,
} from "../../test/work-order-world.js";

/**
 * Specialties are chosen from the service categories (D-121): the choices, the check when a
 * technician is added or edited, the technicians a job is offered to, the check when a job is
 * booked, a category renamed, and the customer's preferred day that the scheduling dialog starts
 * from. The work-order world's services are both in the category "General", which its technicians
 * Jordan and Sam have.
 */

const prisma = getTestPrisma();

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  await disconnectTestPrisma();
});

const TECHNICIANS = "/api/v1/admin/technicians";
const MISSING_ID = "0b6c1e0e-6f1a-4b0e-9f1d-2d9d3a7c9a11";
const CASEY_SIGN_IN = "casey@tech.example.test";

const options = (w: WorkOrderWorld) =>
  w.client.get(`${TECHNICIANS}/specialty-options`, { cookie: w.adminCookie });
const assignable = (w: WorkOrderWorld, query = "") =>
  w.client.get(`${TECHNICIANS}/assignable${query}`, { cookie: w.adminCookie });
const createTech = (w: WorkOrderWorld, body: object) =>
  w.client.post(TECHNICIANS, { cookie: w.adminCookie }).send(body);
const editTech = (w: WorkOrderWorld, id: string, body: object) =>
  w.client.patch(`${TECHNICIANS}/${id}`, { cookie: w.adminCookie }).send(body);
const editService = (w: WorkOrderWorld, id: string, body: object) =>
  w.client.patch(`/api/v1/admin/services/${id}`, { cookie: w.adminCookie }).send(body);

/** A technician who can sign in, whose only specialty is "Cleaning" (a category of its own service). */
async function casey() {
  await createService(prisma, { name: "Home Deep Cleaning", category: "Cleaning" });
  return createLocalTechnician(prisma, CASEY_SIGN_IN, {
    name: "Casey Nguyen",
    calendarColor: "purple",
    specialties: ["Cleaning"],
  });
}

describe("GET /admin/technicians/specialty-options", () => {
  it("lists every service category once, A to Z, archived services included", async () => {
    const w = await workOrderWorld(prisma);
    await createService(prisma, { category: "Cleaning" });
    await createService(prisma, { category: "Air conditioning" });
    await createService(prisma, { category: "air  CONDITIONING" });
    await createService(prisma, {
      category: "Gutters",
      archivedAt: new Date("2026-03-01T12:00:00.000Z"),
    });

    const response = await options(w);

    expect(response.status).toBe(200);
    expect(bodyOf<{ data: string[] }>(response).data).toEqual([
      "Air conditioning",
      "Cleaning",
      "General",
      "Gutters",
    ]);
  });

  it("answers 403 to a customer and to a technician", async () => {
    const w = await workOrderWorld(prisma);
    for (const cookie of [w.alexCookie, w.jordanCookie]) {
      expectApiError(await w.client.get(`${TECHNICIANS}/specialty-options`, { cookie }), {
        status: 403,
        code: ErrorCode.FORBIDDEN,
      });
    }
  });
});

describe("a technician's specialties must be service categories", () => {
  it("refuses a specialty that is not a category, naming it, and stores nothing", async () => {
    const w = await workOrderWorld(prisma);
    const before = await prisma.technician.count();

    const response = await createTech(w, {
      name: "Taylor Brooks",
      specialties: ["General", "Heat pumps"],
    });

    const error = expectApiError(response, { status: 422, code: ErrorCode.VALIDATION_ERROR });
    expect(error.fieldErrors).toEqual({
      specialties:
        "“Heat pumps” is not a service category. Choose specialties from the list of your service categories.",
    });
    expect(await prisma.technician.count()).toBe(before);
  });

  it("stores a specialty in the category's own spelling", async () => {
    const w = await workOrderWorld(prisma);
    await createService(prisma, { category: "Air conditioning" });

    const response = await createTech(w, {
      name: "Taylor Brooks",
      specialties: ["  air   CONDITIONING ", "general"],
    });

    expect(response.status).toBe(201);
    expect(dataOf<AdminTechnicianDto>(response).specialties).toEqual([
      "Air conditioning",
      "General",
    ]);
  });

  it("keeps an old specialty that is not a category while the specialties are left alone", async () => {
    const w = await workOrderWorld(prisma);
    const old = await createTechnician(prisma, {
      name: "Old Timer",
      specialties: ["Heat pumps", "General"],
    });

    const renamed = await editTech(w, old.id, { name: "Old Timer Senior" });
    expect(renamed.status).toBe(200);
    expect(dataOf<AdminTechnicianDto>(renamed).specialties).toEqual(["Heat pumps", "General"]);

    // Changing the specialties: the whole new list must be categories.
    const kept = await editTech(w, old.id, { specialties: ["Heat pumps", "General"] });
    expectApiError(kept, { status: 422, code: ErrorCode.VALIDATION_ERROR });
    expect(
      (await prisma.technician.findUniqueOrThrow({ where: { id: old.id } })).specialties,
    ).toEqual(["Heat pumps", "General"]);

    const dropped = await editTech(w, old.id, { specialties: ["General"] });
    expect(dataOf<AdminTechnicianDto>(dropped).specialties).toEqual(["General"]);
  });
});

describe("GET /admin/technicians/assignable?workOrderId=…: the technicians a job is offered to", () => {
  it("lists only those with the job's service category, and names the category", async () => {
    const w = await workOrderWorld(prisma);
    await casey();
    const job = await insertJob(w, { status: WorkOrderStatus.PENDING_SCHEDULING });

    const response = await assignable(w, `?workOrderId=${job.id}`);

    expect(response.status).toBe(200);
    const body = bodyOf<AssignableTechniciansResponse>(response);
    expect(body.meta).toEqual({ serviceCategory: "General" });
    expect(body.data.map((technician) => technician.name)).toEqual(["Jordan Lee", "Sam Ortiz"]);
  });

  it("offers a job of another category only to who has it", async () => {
    const w = await workOrderWorld(prisma);
    const technician = await casey();
    const cleaning = await prisma.service.findFirstOrThrow({ where: { category: "Cleaning" } });
    const job = await insertJob(w, { status: WorkOrderStatus.PENDING_SCHEDULING });
    await prisma.workOrder.update({ where: { id: job.id }, data: { serviceId: cleaning.id } });

    const body = bodyOf<AssignableTechniciansResponse>(
      await assignable(w, `?workOrderId=${job.id}`),
    );

    expect(body.meta.serviceCategory).toBe("Cleaning");
    expect(body.data.map((candidate) => candidate.id)).toEqual([technician.id]);
  });

  it("without a job lists everyone who is active and can sign in", async () => {
    const w = await workOrderWorld(prisma);
    await casey();

    const body = bodyOf<AssignableTechniciansResponse>(await assignable(w));

    expect(body.meta).toEqual({ serviceCategory: null });
    expect(body.data.map((technician) => technician.name)).toEqual([
      "Casey Nguyen",
      "Jordan Lee",
      "Sam Ortiz",
    ]);
  });

  it("answers 404 for a job that does not exist and 422 for a malformed id or an unknown key", async () => {
    const w = await workOrderWorld(prisma);
    expectApiError(await assignable(w, `?workOrderId=${MISSING_ID}`), {
      status: 404,
      code: ErrorCode.NOT_FOUND,
    });
    expectApiError(await assignable(w, "?workOrderId=not-an-id"), {
      status: 422,
      code: ErrorCode.VALIDATION_ERROR,
    });
    expectApiError(await assignable(w, "?category=General"), {
      status: 422,
      code: ErrorCode.VALIDATION_ERROR,
    });
  });
});

describe("booking a job checks the technician's specialties (422 TECHNICIAN_NOT_QUALIFIED)", () => {
  it("refuses a technician without the job's category and leaves the job as it was", async () => {
    const w = await workOrderWorld(prisma);
    const technician = await casey();
    const job = await newJob(w);
    const eventsBefore = await prisma.activityEvent.count();

    const response = await scheduleRequest(
      w,
      job.id,
      scheduleBody(job, technician.id, at("2026-03-03", "10:00"), at("2026-03-03", "12:00")),
    );

    const error = expectApiError(response, {
      status: 422,
      code: ErrorCode.TECHNICIAN_NOT_QUALIFIED,
    });
    expect(error.fieldErrors?.technicianId).toBe(
      "Casey Nguyen does not have “General” among their specialties, so they cannot be given this job. Choose a technician who has it, or add it to their specialties first.",
    );
    const stored = await prisma.workOrder.findUniqueOrThrow({ where: { id: job.id } });
    expect(stored).toMatchObject({
      status: WorkOrderStatus.PENDING_SCHEDULING,
      technicianId: null,
      scheduledStart: null,
    });
    expect(await prisma.activityEvent.count()).toBe(eventsBefore);
  });

  it("refuses moving a booked job to a technician without its category", async () => {
    const w = await workOrderWorld(prisma);
    const technician = await casey();
    const booked = await schedule(
      w,
      await newJob(w),
      w.jordan.id,
      at("2026-03-03", "10:00"),
      at("2026-03-03", "12:00"),
    );

    const response = await scheduleRequest(
      w,
      booked.id,
      scheduleBody(booked, technician.id, at("2026-03-03", "10:00"), at("2026-03-03", "12:00"), {
        reason: "Jordan is off sick that morning.",
      }),
    );

    expectApiError(response, { status: 422, code: ErrorCode.TECHNICIAN_NOT_QUALIFIED });
    expect(
      (await prisma.workOrder.findUniqueOrThrow({ where: { id: booked.id } })).technicianId,
    ).toBe(w.jordan.id);
  });

  it("books a technician who has the category, whatever its case", async () => {
    const w = await workOrderWorld(prisma);
    await prisma.technician.update({
      where: { id: w.sam.id },
      data: { specialties: ["general"] },
    });

    const booked = await schedule(
      w,
      await newJob(w),
      w.sam.id,
      at("2026-03-03", "10:00"),
      at("2026-03-03", "12:00"),
    );

    expect(booked.status).toBe(WorkOrderStatus.SCHEDULED);
    expect(booked.technician?.id).toBe(w.sam.id);
  });
});

describe("renaming a service category renames the technicians' specialty", () => {
  it("renames it once no service has the old category, and records it on each technician", async () => {
    const w = await workOrderWorld(prisma);
    await prisma.technician.update({
      where: { id: w.sam.id },
      data: { specialties: ["General", "Repairs"] },
    });

    // The other service still has "General": nothing changes yet.
    expect((await editService(w, w.service.id, { category: "Repairs" })).status).toBe(200);
    expect(
      (await prisma.technician.findUniqueOrThrow({ where: { id: w.jordan.id } })).specialties,
    ).toEqual(["General"]);

    expect((await editService(w, w.fixedService.id, { category: "Repairs" })).status).toBe(200);

    const after = await prisma.technician.findMany({
      where: { id: { in: [w.jordan.id, w.sam.id] } },
      orderBy: { name: "asc" },
    });
    expect(after.map((technician) => technician.specialties)).toEqual([["Repairs"], ["Repairs"]]);
    const events = await prisma.activityEvent.findMany({
      where: { entityType: "TECHNICIAN", entityId: w.jordan.id },
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: "technician.updated",
      metadata: { changedFields: ["specialties"] },
    });
    // The job of the renamed category is still offered to them.
    const job = await insertJob(w, { status: WorkOrderStatus.PENDING_SCHEDULING });
    const offered = bodyOf<AssignableTechniciansResponse>(
      await assignable(w, `?workOrderId=${job.id}`),
    );
    expect(offered.data.map((technician) => technician.name)).toEqual(["Jordan Lee", "Sam Ortiz"]);
  });

  it("changes nothing when only the spelling of the category changes", async () => {
    const w = await workOrderWorld(prisma);
    await editService(w, w.service.id, { category: "GENERAL" });
    await editService(w, w.fixedService.id, { category: "general" });

    expect(
      (await prisma.technician.findUniqueOrThrow({ where: { id: w.jordan.id } })).specialties,
    ).toEqual(["General"]);
    expect(await prisma.activityEvent.count({ where: { entityType: "TECHNICIAN" } })).toBe(0);
  });
});

describe("the customer's preferred day travels with the job (the scheduling dialog starts from it)", () => {
  it("is on the admin's job, as the request has it", async () => {
    const w = await workOrderWorld(prisma);
    const job = await newJob(w);
    const request = await prisma.serviceRequest.findUniqueOrThrow({
      where: { id: job.request.id },
    });

    const read = await w.client.get(`${ADMIN_WORK_ORDERS}/${job.id}`, { cookie: w.adminCookie });

    expect(dataOf<AdminWorkOrderDto>(read).request).toEqual({
      id: request.id,
      reference: request.reference,
      preferredDate: request.preferredDate.toISOString().slice(0, 10),
      preferredWindow: request.preferredWindow,
    });
  });

  it("is on a job waiting for a time on the calendar", async () => {
    const w = await workOrderWorld(prisma);
    const request = await makeRequest(w, {
      status: "CONVERTED_TO_JOB",
      preferredDate: new Date("2026-03-05"),
      preferredWindow: "AFTERNOON",
    });
    const job = await insertJob(w, { status: WorkOrderStatus.PENDING_SCHEDULING });
    await prisma.workOrder.update({ where: { id: job.id }, data: { requestId: request.id } });

    const calendar = dataOf<CalendarDto>(
      await w.client.get("/api/v1/admin/calendar?from=2026-03-02&to=2026-03-08", {
        cookie: w.adminCookie,
      }),
    );

    expect(calendar.needsScheduling.find((waiting) => waiting.id === job.id)).toMatchObject({
      preferredDate: "2026-03-05",
      preferredWindow: "AFTERNOON",
    });
  });
});
