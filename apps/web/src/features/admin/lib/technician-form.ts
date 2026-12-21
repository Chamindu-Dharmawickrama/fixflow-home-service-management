import {
  type AdminTechnicianDto,
  type CreateTechnicianBody,
  isValidCustomerPhone,
  LIMITS,
  normalizeCustomerPhone,
  specialtyKey,
  TECHNICIAN_COLORS,
  type TechnicianColor,
} from "@fixflow/shared";
import { z } from "zod";

/**
 * The technician form: its values, the checks that give feedback beside each field, and the
 * translation to the API. The checks only save a round trip; the API applies the same rules again
 * and is the authority (CLAUDE.md §7).
 */

const T = LIMITS.technician;
const NAME = LIMITS.personName;

export const technicianFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the name.")
    .refine(
      (value) => value.length === 0 || value.length >= NAME.minLength,
      `The name must be at least ${String(NAME.minLength)} characters.`,
    )
    .max(NAME.maxLength, `The name must be ${String(NAME.maxLength)} characters or fewer.`),
  phone: z
    .string()
    .refine(
      (value) =>
        normalizeCustomerPhone(value) === "" || isValidCustomerPhone(normalizeCustomerPhone(value)),
      "Enter a phone number with 7 to 15 digits, like (212) 555-0151. Use only digits, spaces, + - and brackets.",
    ),
  email: z
    .string()
    .trim()
    .max(LIMITS.email.maxLength, "The email address is too long.")
    .refine(
      (value) => value === "" || z.email().safeParse(value).success,
      "Enter a valid email address, like name@example.com.",
    ),
  /**
   * Service categories (D-121), ticked in a fixed list. A specialty kept from before that is not a
   * category any more stays in the value until the form is saved, which leaves it out.
   */
  specialties: z
    .array(z.string())
    .max(
      T.specialties.maxItems,
      `Choose no more than ${String(T.specialties.maxItems)} specialties.`,
    ),
  notes: z
    .string()
    .trim()
    .max(T.notes.maxLength, `The notes must be ${String(T.notes.maxLength)} characters or fewer.`),
  calendarColor: z.enum(TECHNICIAN_COLORS, "Choose a colour."),
});

/** Text as an input holds it, the specialties as a list, the colour as a palette key. */
export type TechnicianFormValues = z.input<typeof technicianFormSchema>;

/** A blank form for a new technician, offered the colour the fewest others have. */
export function emptyTechnicianValues(calendarColor: TechnicianColor): TechnicianFormValues {
  return {
    name: "",
    phone: "",
    email: "",
    specialties: [],
    notes: "",
    calendarColor,
  };
}

export function technicianToFormValues(technician: AdminTechnicianDto): TechnicianFormValues {
  return {
    name: technician.name,
    phone: technician.phone ?? "",
    email: technician.email ?? "",
    specialties: [...technician.specialties],
    notes: technician.notes ?? "",
    calendarColor: technician.calendarColor,
  };
}

/** What the API takes for a technician (`POST`, and in part `PATCH`): every field, blanks as `null`. */
export type TechnicianBody = Required<CreateTechnicianBody>;

const orNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};

export function toTechnicianBody(values: TechnicianFormValues): TechnicianBody {
  return {
    name: values.name.trim(),
    phone: orNull(normalizeCustomerPhone(values.phone)),
    email: orNull(values.email.toLowerCase()),
    specialties: values.specialties.map((tag) => tag.trim()).filter((tag) => tag !== ""),
    notes: orNull(values.notes),
    calendarColor: values.calendarColor,
  };
}

/** The labels the error summary and screen readers use for each field. */
export const TECHNICIAN_FIELD_LABELS: Record<string, string> = {
  name: "Name",
  phone: "Phone number",
  email: "Email address",
  specialties: "Specialties",
  notes: "Notes",
  calendarColor: "Calendar colour",
};

/**
 * The form field an API error belongs to. The specialties are one control, so an error against one
 * tag (`specialties.3`) is shown on the group.
 */
export function formFieldForApiError(field: string): string {
  return field.startsWith("specialties.") ? "specialties" : field;
}

// ---- Specialties from the service categories (D-121) -------------------------------------------

export interface SortedSpecialties {
  /** The specialties that are categories, in the categories' own spelling and order. */
  chosen: string[];
  /** The ones that are not (kept from before the list was fixed): saving leaves them out. */
  unknown: string[];
}

/** Sorts specialties into the categories they are and the ones that are not categories. */
export function sortSpecialties(
  specialties: readonly string[],
  options: readonly string[],
): SortedSpecialties {
  const held = new Set(specialties.map(specialtyKey));
  const known = new Set(options.map(specialtyKey));
  return {
    chosen: options.filter((option) => held.has(specialtyKey(option))),
    unknown: specialties.filter((specialty) => !known.has(specialtyKey(specialty))),
  };
}

/** The specialties with one category ticked or unticked; the rest stay as they are. */
export function toggleSpecialty(
  specialties: readonly string[],
  option: string,
  checked: boolean,
): string[] {
  const key = specialtyKey(option);
  const without = specialties.filter((specialty) => specialtyKey(specialty) !== key);
  return checked ? [...without, option] : without;
}
