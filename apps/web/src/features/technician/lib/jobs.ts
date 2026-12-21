import { LIMITS, type TechnicianJobView, WORK_ORDER_UPDATE_RULES } from "@fixflow/shared";
import { z } from "zod";

import type { SearchParamsInput } from "@/lib/url";

/** The technician area (T28, D-120): their jobs, the ones they finished, and their profile. */
export const TECHNICIAN_HOME_PATH = "/technician";
export const TECHNICIAN_COMPLETED_PATH = "/technician/completed";
export const TECHNICIAN_PROFILE_PATH = "/technician/profile";

/** One job's page: the id, never the reference, is the key (BR-21). */
export function technicianJobPath(id: string): string {
  return `/technician/jobs/${encodeURIComponent(id)}`;
}

export const TECHNICIAN_JOBS_PAGE_SIZE = LIMITS.pagination.defaultPageSize;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The page number from the address; anything unusable is the first page (D-40). */
export function parsePage(params: SearchParamsInput): number {
  const page = first(params.page);
  return page !== undefined && /^\d+$/.test(page) && Number(page) >= 1
    ? Math.min(Number(page), LIMITS.pagination.maxPage)
    : 1;
}

/** `GET /technician/jobs` for one list and page. */
export function technicianJobsQuery(view: TechnicianJobView, page: number): string {
  return new URLSearchParams({
    view,
    page: String(page),
    pageSize: String(TECHNICIAN_JOBS_PAGE_SIZE),
  }).toString();
}

/**
 * The "Add an update" form: a message and whether it is progress or a problem. The API applies the
 * same rules again and is the authority.
 */
export const updateFormSchema = z.object({
  message: z
    .string()
    .trim()
    .min(
      WORK_ORDER_UPDATE_RULES.message.minLength,
      `Write at least ${WORK_ORDER_UPDATE_RULES.message.minLength} characters, so the team knows what happened.`,
    )
    .max(
      WORK_ORDER_UPDATE_RULES.message.maxLength,
      `An update must be ${WORK_ORDER_UPDATE_RULES.message.maxLength} characters or fewer.`,
    ),
});

export type UpdateFormValues = z.input<typeof updateFormSchema>;
