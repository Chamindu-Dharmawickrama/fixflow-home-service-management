import { specialtyKey } from "@fixflow/shared";

import type { DbClient } from "../../lib/db.js";
import { validation } from "../../lib/errors.js";

/**
 * A technician's specialties are chosen from the service categories (D-121): the categories of the
 * services in the catalogue, archived ones included (an archived service can be restored, and its
 * open jobs still need a technician). A specialty is stored in the category's own spelling, so the
 * job's category and the technician's specialty read the same everywhere; they are compared with
 * {@link specialtyKey} (ignoring case and extra spaces).
 */

/** The service categories, each once in the spelling of the first service that has it, A to Z. */
export async function listServiceCategories(db: Pick<DbClient, "service">): Promise<string[]> {
  const rows = await db.service.findMany({
    select: { category: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const byKey = new Map<string, string>();
  for (const { category } of rows) {
    const key = specialtyKey(category);
    if (key !== "" && !byKey.has(key)) {
      byKey.set(key, category.replace(/\s+/g, " ").trim());
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/** The message for a specialty that is not a service category. */
export function unknownSpecialtyMessage(specialty: string): string {
  return `“${specialty}” is not a service category. Choose specialties from the list of your service categories.`;
}

/**
 * The specialties as the categories spell them, or `422` naming the first one that is not a service
 * category. The input has been tidied by the schema (no blanks, no repeats ignoring case).
 */
export async function resolveSpecialties(
  db: Pick<DbClient, "service">,
  specialties: readonly string[],
): Promise<string[]> {
  if (specialties.length === 0) {
    return [];
  }
  const categories = new Map(
    (await listServiceCategories(db)).map((category) => [specialtyKey(category), category]),
  );
  const resolved: string[] = [];
  for (const specialty of specialties) {
    const category = categories.get(specialtyKey(specialty));
    if (category === undefined) {
      throw validation({ specialties: unknownSpecialtyMessage(specialty) });
    }
    if (!resolved.includes(category)) {
      resolved.push(category);
    }
  }
  return resolved;
}

/**
 * The specialties after a category was renamed: the old one becomes the new one, in the same place,
 * without a repeat. `null` when the technician did not have the old one.
 */
export function renamedSpecialties(
  specialties: readonly string[],
  from: string,
  to: string,
): string[] | null {
  const fromKey = specialtyKey(from);
  if (!specialties.some((specialty) => specialtyKey(specialty) === fromKey)) {
    return null;
  }
  const toKey = specialtyKey(to);
  const next: string[] = [];
  for (const specialty of specialties) {
    const key = specialtyKey(specialty);
    const value = key === fromKey ? to : specialty;
    const valueKey = key === fromKey ? toKey : key;
    if (!next.some((existing) => specialtyKey(existing) === valueKey)) {
      next.push(value);
    }
  }
  return next;
}
