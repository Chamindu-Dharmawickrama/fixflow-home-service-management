import type { PaginatedResponse } from "./api.js";
import type { WorkOrderStatus } from "./enums.js";

/**
 * Technician resources as the API serves them (FR-060 to FR-063, T16, T28). A technician is a record
 * the business schedules. The admin may also give them **sign-in access** (D-120): a `TECHNICIAN`
 * user linked to the record, with which they see and progress the jobs assigned to them. Most of
 * this file is the admin's view; {@link TechnicianProfileDto} is the technician's own. Customers are
 * only ever shown a technician's display name (T18).
 */

/** How far ahead a technician's "upcoming" assignments reach, counted in business-calendar days from today. */
export const TECHNICIAN_UPCOMING_DAYS = 14;

/** How many days the availability summary covers, starting with today. */
export const TECHNICIAN_AVAILABILITY_DAYS = 7;

/**
 * The calendar colours a technician can be given: keys, never colour values. Each key has tokens in
 * the web app's `globals.css` (`--color-cal-<key>` for text and the edge, `-soft` for the fill of a
 * block) whose contrast is tested, so a block of any colour stays readable on the scheduling calendar
 * (T19). The order is the order they are offered, and the order a new technician is given one.
 */
export const TECHNICIAN_COLORS = [
  "blue",
  "green",
  "amber",
  "purple",
  "rose",
  "teal",
  "orange",
  "slate",
] as const;
export type TechnicianColor = (typeof TECHNICIAN_COLORS)[number];

export function isTechnicianColor(value: unknown): value is TechnicianColor {
  return TECHNICIAN_COLORS.some((color) => color === value);
}

/** What the admin can do to a technician from their current state (D-43). The UI shows only these. */
export const TechnicianAction = {
  EDIT: "EDIT",
  DEACTIVATE: "DEACTIVATE",
  ACTIVATE: "ACTIVATE",
  /** Create their sign-in (an email and a temporary password). Listed while they have none. */
  GRANT_ACCESS: "GRANT_ACCESS",
  /** Give them a new temporary password, signing them out everywhere. */
  SET_PASSWORD: "SET_PASSWORD",
  /** Stop them signing in (their sessions end at once); their jobs stay assigned. */
  DISABLE_ACCESS: "DISABLE_ACCESS",
  /** Let them sign in again. */
  ENABLE_ACCESS: "ENABLE_ACCESS",
} as const;
export type TechnicianAction = (typeof TechnicianAction)[keyof typeof TechnicianAction];

/**
 * Whether a technician can sign in (D-120): `NONE` until the admin gives them access, then `ACTIVE`,
 * or `DISABLED` while the admin has turned it off. Only a technician whose access is `ACTIVE` (and
 * who is active) can be given new jobs, because only they can start and complete them.
 */
export const TechnicianSignInState = {
  NONE: "NONE",
  ACTIVE: "ACTIVE",
  DISABLED: "DISABLED",
} as const;
export type TechnicianSignInState =
  (typeof TechnicianSignInState)[keyof typeof TechnicianSignInState];

export const TECHNICIAN_SIGN_IN_LABELS = {
  NONE: "No sign-in",
  ACTIVE: "Can sign in",
  DISABLED: "Sign-in turned off",
} as const satisfies Record<TechnicianSignInState, string>;

/** The `active` filter of `GET /admin/technicians`. Leave it out, or send `all`, for everyone. */
export const TECHNICIAN_ACTIVE_FILTERS = ["true", "false", "all"] as const;
export type TechnicianActiveFilter = (typeof TECHNICIAN_ACTIVE_FILTERS)[number];

/** The `sort` fields of `GET /admin/technicians`. */
export const ADMIN_TECHNICIAN_SORT_FIELDS = ["name"] as const;
export type AdminTechnicianSortField = (typeof ADMIN_TECHNICIAN_SORT_FIELDS)[number];

/** The job a technician does next, for the list. */
export interface TechnicianNextJobDto {
  /** The job's id, for its page (`/app/jobs/:id`); the reference is a label, never the address. */
  id: string;
  /** `JOB-YYYY-NNNNN`. */
  reference: string;
  /** ISO 8601 instant. */
  scheduledStart: string;
}

/** A technician in the list. Their internal notes are not part of it. */
export interface AdminTechnicianListItemDto {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  /** Free tags such as "Heat pumps", in the order they were entered. */
  specialties: string[];
  calendarColor: TechnicianColor;
  isActive: boolean;
  /** Whether they can sign in (D-120). */
  signIn: TechnicianSignInState;
  /**
   * Assignments that have not finished yet and start within the next {@link TECHNICIAN_UPCOMING_DAYS}
   * days: scheduled or in progress, whose appointment has not ended (D-103).
   */
  upcomingJobCount: number;
  /** The first of those, or `null` when there are none. */
  nextJob: TechnicianNextJobDto | null;
  availableActions: TechnicianAction[];
}

/** One upcoming assignment on a technician's page. */
export interface TechnicianAssignmentDto {
  /** The job's id, for its page (`/app/jobs/:id`). */
  id: string;
  reference: string;
  customerName: string;
  serviceName: string;
  /** ISO 8601 instants. */
  scheduledStart: string;
  scheduledEnd: string;
  status: WorkOrderStatus;
}

/** How much of one business day a technician is booked for. */
export interface TechnicianAvailabilityDayDto {
  /** The business-calendar day, `YYYY-MM-DD`. */
  date: string;
  /** Minutes of appointments that fall on that day (one that crosses midnight is split between the days). */
  scheduledMinutes: number;
}

/**
 * One technician in full: the answer of every single-technician endpoint (read, create, edit,
 * activate, deactivate). After a deactivation `upcomingJobCount` is the number of assignments that
 * stay with them, which the page tells the admin about (FR-060).
 */
export interface AdminTechnicianDto extends AdminTechnicianListItemDto {
  /** Internal. Never in a customer-facing shape. */
  notes: string | null;
  /** Their sign-in, or `null` while they have none (D-120). Never a password or its hash. */
  access: TechnicianAccessDto | null;
  createdAt: string;
  updatedAt: string;
  /** Soonest first, within the next {@link TECHNICIAN_UPCOMING_DAYS} days. */
  upcomingAssignments: TechnicianAssignmentDto[];
  /** Today and the following days, {@link TECHNICIAN_AVAILABILITY_DAYS} in all, oldest first. */
  availability: TechnicianAvailabilityDayDto[];
}

export interface AdminTechnicianListMeta {
  /** Technicians per tab, ignoring the search text, so the tabs can say how many each holds. */
  counts: { all: number; active: number; inactive: number };
  /** The colour a new technician is offered first: the one the fewest technicians have. */
  suggestedColor: TechnicianColor;
}

/** `GET /admin/technicians`: the standard list envelope plus the tab counts. */
export interface AdminTechnicianListResponse extends PaginatedResponse<AdminTechnicianListItemDto> {
  meta: AdminTechnicianListMeta;
}

/** `GET /admin/technicians/assignable`: who can be given a new job. */
export interface AssignableTechnicianDto {
  id: string;
  name: string;
  specialties: string[];
  calendarColor: TechnicianColor;
}

/**
 * `GET /admin/technicians/assignable?workOrderId=…`: who can be given that job (D-121): active,
 * able to sign in, and with the job's service category among their specialties. Without a job, every
 * technician who is active and can sign in, and `serviceCategory` is `null`.
 */
export interface AssignableTechniciansResponse {
  data: AssignableTechnicianDto[];
  meta: {
    /** The category of the job's service, which the technicians listed have as a specialty. */
    serviceCategory: string | null;
  };
}

/**
 * `GET /admin/technicians/specialty-options`: the specialties a technician may be given, A to Z. They
 * are the categories of the services in the catalogue (D-121), so a technician's specialty always
 * names work the business takes on, and a job of that category can be given to them.
 */
export type TechnicianSpecialtyOptionsResponse = { data: string[] };

/**
 * A specialty or a category as it is compared (D-121): spaces made single, trimmed, ignoring case.
 * "Air  conditioning " and "air conditioning" are the same category.
 */
export function specialtyKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Whether a technician with these specialties may be given a job of that service category (D-121). */
export function hasSpecialty(specialties: readonly string[], category: string): boolean {
  const wanted = specialtyKey(category);
  return specialties.some((specialty) => specialtyKey(specialty) === wanted);
}

/**
 * `POST /admin/technicians`. Every field but the name may be left out; a blank phone, email or notes
 * is stored as nothing. Without a colour the technician gets the one the fewest others have.
 */
export interface CreateTechnicianBody {
  name: string;
  phone?: string | null;
  email?: string | null;
  specialties?: string[];
  notes?: string | null;
  calendarColor?: TechnicianColor;
}

/** `PATCH /admin/technicians/:id`: any subset, at least one field. Use the activate and deactivate endpoints for `isActive`. */
export type UpdateTechnicianBody = Partial<CreateTechnicianBody>;

/** A technician's sign-in, as the admin sees it (D-120). */
export interface TechnicianAccessDto {
  /** The email address they sign in with. It may differ from the contact email on the record. */
  email: string;
  /** `false` while the admin has turned their access off. */
  isActive: boolean;
  /** ISO 8601 instant of their last sign-in, or `null` if they have never signed in. */
  lastSignInAt: string | null;
  /** When the access was created. */
  createdAt: string;
}

/**
 * `POST /admin/technicians/:id/access`: create the technician's sign-in. The admin chooses a
 * temporary password (the same policy as every password, D-51) and gives it to the technician, who
 * can change it on their profile. The email must not belong to another account, and an address on
 * the admin allowlist is refused.
 */
export interface GrantTechnicianAccessBody {
  email: string;
  password: string;
}

/** `POST /admin/technicians/:id/access/password`: a new temporary password. Every session of theirs ends. */
export interface SetTechnicianPasswordBody {
  password: string;
}

/** `GET /technician/profile`: the signed-in technician's own record and sign-in (D-120). */
export interface TechnicianProfileDto {
  id: string;
  name: string;
  phone: string | null;
  /** The contact email the business keeps for them. */
  email: string | null;
  specialties: string[];
  /** `false` when the business has stopped giving them new jobs; their current jobs stay theirs. */
  isActive: boolean;
  /** The email address they sign in with. */
  signInEmail: string;
  /** Jobs booked with them that are not finished, and jobs they have completed. */
  assignedJobCount: number;
  completedJobCount: number;
}
