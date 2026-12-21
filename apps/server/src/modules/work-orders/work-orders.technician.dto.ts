import {
  type TechnicianJobDto,
  type TechnicianJobListItemDto,
  workOrderStatusLabel,
  WorkOrderUpdateKind,
} from "@fixflow/shared";

import type { Prisma } from "../../generated/prisma/client.js";
import { availableTechnicianJobActions } from "./work-orders.domain.js";
import { toWorkOrderUpdateDto, WORK_ORDER_UPDATES_SELECT } from "./work-orders.dto.js";

/**
 * Serializers for the technician's view of their jobs (T28, D-120). They are built from selects that
 * name every column, so nothing reaches a technician by accident: no money (the agreed lines come
 * without prices), no customer email, no internal request notes, no cancellation reason and nothing
 * of another technician's work. The customer's view (`work-orders.customer.dto.ts`) and the admin's
 * (`work-orders.dto.ts`) are separate functions.
 */

/** What the technician's lists read of a job. */
export const TECHNICIAN_LIST_SELECT = {
  id: true,
  reference: true,
  status: true,
  serviceNameSnapshot: true,
  addressCity: true,
  scheduledStart: true,
  scheduledEnd: true,
  startedAt: true,
  completedAt: true,
  customer: { select: { user: { select: { name: true } } } },
  _count: { select: { updates: { where: { kind: WorkOrderUpdateKind.ISSUE } } } },
} as const satisfies Prisma.WorkOrderSelect;

export type TechnicianListRow = Prisma.WorkOrderGetPayload<{
  select: typeof TECHNICIAN_LIST_SELECT;
}>;

export function toTechnicianJobListItem(row: TechnicianListRow): TechnicianJobListItemDto {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    statusLabel: workOrderStatusLabel(row.status),
    serviceName: row.serviceNameSnapshot,
    customerName: row.customer.user.name,
    city: row.addressCity,
    scheduledStart: row.scheduledStart?.toISOString() ?? null,
    scheduledEnd: row.scheduledEnd?.toISOString() ?? null,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    issueCount: row._count.updates,
  };
}

/** What the technician's job page reads of a job. */
export const TECHNICIAN_DETAIL_SELECT = {
  id: true,
  reference: true,
  status: true,
  serviceNameSnapshot: true,
  scopeDescription: true,
  addressLine1: true,
  addressLine2: true,
  addressCity: true,
  addressRegion: true,
  addressPostalCode: true,
  accessNotesSnapshot: true,
  scheduledStart: true,
  scheduledEnd: true,
  startedAt: true,
  completedAt: true,
  completionNote: true,
  internalCompletionNote: true,
  customer: { select: { phone: true, user: { select: { name: true } } } },
  quotation: {
    select: { lineItems: { orderBy: { position: "asc" }, select: { description: true } } },
  },
  updates: WORK_ORDER_UPDATES_SELECT,
} as const satisfies Prisma.WorkOrderSelect;

export type TechnicianDetailRow = Prisma.WorkOrderGetPayload<{
  select: typeof TECHNICIAN_DETAIL_SELECT;
}>;

export function toTechnicianJobDto(row: TechnicianDetailRow): TechnicianJobDto {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    statusLabel: workOrderStatusLabel(row.status),
    serviceName: row.serviceNameSnapshot,
    scopeDescription: row.scopeDescription,
    agreedWork: row.quotation.lineItems.map((line) => line.description),
    scheduledStart: row.scheduledStart?.toISOString() ?? null,
    scheduledEnd: row.scheduledEnd?.toISOString() ?? null,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    completionNote: row.completionNote,
    internalCompletionNote: row.internalCompletionNote,
    customer: { name: row.customer.user.name, phone: row.customer.phone },
    address: {
      line1: row.addressLine1,
      line2: row.addressLine2,
      city: row.addressCity,
      region: row.addressRegion,
      postalCode: row.addressPostalCode,
      accessNotes: row.accessNotesSnapshot,
    },
    updates: row.updates.map(toWorkOrderUpdateDto),
    availableActions: availableTechnicianJobActions(row.status),
  };
}
