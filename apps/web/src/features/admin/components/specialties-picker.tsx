"use client";

import { specialtyKey } from "@fixflow/shared";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Checkbox } from "@/components/ui/checkbox";

import { sortSpecialties, toggleSpecialty } from "../lib/technician-form";

/** Where the service catalogue is edited: a new category becomes a specialty here. */
export const SERVICE_CATALOGUE_PATH = "/app/settings/services";

export interface SpecialtiesPickerProps {
  /** The service categories, A to Z (`GET /admin/technicians/specialty-options`). */
  options: readonly string[];
  /** The specialties held now; one kept from before that is not a category is named below the list. */
  value: readonly string[];
  onChange: (specialties: string[]) => void;
  disabled?: boolean | undefined;
  /** The first box's DOM id, as `FormFieldGroup` passes it (the error summary moves focus to it). */
  id?: string | undefined;
  "aria-invalid"?: true | undefined;
  "aria-describedby"?: string | undefined;
}

/**
 * A technician's specialties, ticked from the service categories (D-121). A technician is only
 * offered for the jobs of the categories they have, so there is no free text: a specialty that is
 * not a category would match no job. A specialty kept from before the list was fixed is named in a
 * note and left out when the form is saved. With no services yet there is nothing to tick, and the
 * note says where categories come from. Wrap it in a `FormFieldGroup` for the legend and the error.
 */
export function SpecialtiesPicker({
  options,
  value,
  onChange,
  disabled = false,
  id,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: SpecialtiesPickerProps) {
  const held = new Set(value.map(specialtyKey));
  const { unknown } = sortSpecialties(value, options);
  const baseId = id ?? "technician-specialties";

  return (
    <div className="flex flex-col gap-3">
      {options.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          There are no service categories yet. Add a service in{" "}
          <Link
            href={SERVICE_CATALOGUE_PATH}
            className="font-medium text-brand underline underline-offset-4"
          >
            the service catalogue
          </Link>{" "}
          first: its category becomes a specialty you can choose here.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          {options.map((option, index) => {
            const boxId = index === 0 ? baseId : `${baseId}-${String(index)}`;
            return (
              <li key={option} className="flex min-w-0 items-start gap-2.5">
                <Checkbox
                  id={boxId}
                  checked={held.has(specialtyKey(option))}
                  disabled={disabled}
                  aria-invalid={ariaInvalid}
                  aria-describedby={ariaDescribedBy}
                  className="mt-0.5"
                  onCheckedChange={(checked) => {
                    onChange(toggleSpecialty(value, option, checked === true));
                  }}
                />
                <label
                  htmlFor={boxId}
                  className="min-w-0 text-sm text-ink [overflow-wrap:anywhere]"
                >
                  {option}
                </label>
              </li>
            );
          })}
        </ul>
      )}

      {unknown.length === 0 ? null : (
        <p
          role="note"
          className="flex items-start gap-2 rounded-lg border border-attention-edge bg-attention-soft p-3 text-sm text-attention [overflow-wrap:anywhere]"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            Not a service category, so removed when you save: {unknown.join(", ")}. Tick the
            category that covers that work instead.
          </span>
        </p>
      )}
    </div>
  );
}
