import type { TechnicianJobDto, TechnicianJobListItemDto } from "@fixflow/shared";

/** Fictional data for the technician area's component tests (T28, D-120). */

export const TECH_JOB_ID = "c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f";

/** A job booked with the technician for 10:00 to 12:00 on 3 March 2026 in New York. */
export function technicianJob(overrides: Partial<TechnicianJobDto> = {}): TechnicianJobDto {
  return {
    id: TECH_JOB_ID,
    reference: "JOB-2026-00007",
    status: "SCHEDULED",
    statusLabel: "Scheduled",
    serviceName: "AC Repair",
    scopeDescription:
      "The outdoor unit hums and the house does not cool.\n\nAgreed work:\n- Diagnostic visit\n- Replace run capacitor",
    agreedWork: ["Diagnostic visit", "Replace run capacitor"],
    scheduledStart: "2026-03-03T15:00:00.000Z",
    scheduledEnd: "2026-03-03T17:00:00.000Z",
    startedAt: null,
    completedAt: null,
    completionNote: null,
    internalCompletionNote: null,
    customer: { name: "Amara Okafor", phone: "(212) 555-0100" },
    address: {
      line1: "214 Larkspur Lane",
      line2: null,
      city: "Harbor City",
      region: "NY",
      postalCode: "10001",
      accessNotes: "Side gate code is 4471.",
    },
    updates: [],
    availableActions: ["START", "REPORT_ISSUE"],
    ...overrides,
  };
}

/** The same job, under way. */
export function technicianJobInProgress(
  overrides: Partial<TechnicianJobDto> = {},
): TechnicianJobDto {
  return technicianJob({
    status: "IN_PROGRESS",
    statusLabel: "In progress",
    startedAt: "2026-03-03T15:05:00.000Z",
    availableActions: ["ADD_PROGRESS", "REPORT_ISSUE", "COMPLETE"],
    ...overrides,
  });
}

/** The job as a list card. */
export function technicianJobListItem(
  overrides: Partial<TechnicianJobListItemDto> = {},
): TechnicianJobListItemDto {
  return {
    id: TECH_JOB_ID,
    reference: "JOB-2026-00007",
    status: "SCHEDULED",
    statusLabel: "Scheduled",
    serviceName: "AC Repair",
    customerName: "Amara Okafor",
    city: "Harbor City",
    scheduledStart: "2026-03-03T15:00:00.000Z",
    scheduledEnd: "2026-03-03T17:00:00.000Z",
    startedAt: null,
    completedAt: null,
    issueCount: 0,
    ...overrides,
  };
}
