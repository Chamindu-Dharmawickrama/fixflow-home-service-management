import {
  type AdminTechnicianListItemDto,
  TECHNICIAN_SIGN_IN_LABELS,
  TechnicianSignInState,
  technicianState,
} from "@fixflow/shared";
import { Mail, Phone } from "lucide-react";
import Link from "next/link";

import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { DateTimeText } from "@/components/ui/date-time-text";
import { ReferenceText } from "@/components/ui/reference-text";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";

import { adminJobPath } from "../lib/jobs";
import { TECHNICIAN_COLOR_STYLES } from "../lib/technician-colors";
import { adminTechnicianPath } from "../lib/technicians";
import { SpecialtyTags } from "./specialty-tags";

/** A technician's name with the colour of their jobs beside it. The dot is decoration: the name says who. */
export function TechnicianName({
  name,
  color,
  className,
}: {
  name: string;
  color: AdminTechnicianListItemDto["calendarColor"];
  className?: string | undefined;
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <span
        aria-hidden="true"
        className={cn("size-3 shrink-0 rounded-full", TECHNICIAN_COLOR_STYLES[color].dot)}
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
    </span>
  );
}

function columnsFor(timeZone: string): DataTableColumn<AdminTechnicianListItemDto>[] {
  return [
    {
      id: "name",
      header: "Technician",
      primary: true,
      sortable: true,
      cell: (technician) => (
        <TechnicianName name={technician.name} color={technician.calendarColor} />
      ),
    },
    {
      id: "specialties",
      header: "Specialties",
      cell: (technician) =>
        technician.specialties.length === 0 ? (
          <span className="text-ink-secondary">None added</span>
        ) : (
          <SpecialtyTags tags={technician.specialties} label="Specialties" />
        ),
    },
    {
      id: "contact",
      header: "Contact",
      cell: (technician) =>
        technician.email === null && technician.phone === null ? (
          <span className="text-ink-secondary">No contact details</span>
        ) : (
          <span className="flex min-w-0 flex-col gap-1">
            {technician.email === null ? null : (
              <span className="flex items-center gap-1.5 break-all">
                <Mail aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
                <span>
                  <span className="sr-only">Email:</span> {technician.email}
                </span>
              </span>
            )}
            {technician.phone === null ? null : (
              <span className="flex items-center gap-1.5">
                <Phone aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
                <span>
                  <span className="sr-only">Phone:</span> {technician.phone}
                </span>
              </span>
            )}
          </span>
        ),
    },
    {
      id: "status",
      header: "Status",
      // Whether they can sign in (D-120) goes under the status: only one who can is given jobs.
      cell: (technician) => (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge kind="technician" status={technicianState(technician)} />
          {technician.signIn === TechnicianSignInState.ACTIVE ? null : (
            <span className="text-xs text-ink-secondary">
              {TECHNICIAN_SIGN_IN_LABELS[technician.signIn]}
            </span>
          )}
        </span>
      ),
    },
    {
      id: "upcomingJobCount",
      header: "Upcoming jobs",
      align: "right",
      cell: (technician) => technician.upcomingJobCount,
    },
    {
      id: "nextJob",
      header: "Next job",
      cell: (technician) =>
        technician.nextJob === null ? (
          <span className="text-ink-secondary">None scheduled</span>
        ) : (
          <span className="flex flex-col">
            <DateTimeText
              value={technician.nextJob.scheduledStart}
              timeZone={timeZone}
              display="dateTime"
            />
            {/* The row is one big link to the technician; `relative z-10` keeps this second link clickable (T17, F-74). */}
            <Link
              href={adminJobPath(technician.nextJob.id)}
              className="relative z-10 inline-flex min-h-6 items-center text-xs font-medium text-brand underline-offset-4 hover:underline"
            >
              <ReferenceText reference={technician.nextJob.reference} />
            </Link>
          </span>
        ),
    },
  ];
}

export interface TechniciansTableProps {
  technicians: readonly AdminTechnicianListItemDto[];
  timeZone: string;
  sort: { field: string; order: "asc" | "desc" };
  /** The link the "Technician" column header goes to. */
  getSortHref: (field: string) => string;
}

/**
 * The technicians as a table, or as cards below 1024 px where six columns do not fit. The name is
 * the link to the technician's page. Times are shown in the business's time zone, from its settings.
 */
export function TechniciansTable({
  technicians,
  timeZone,
  sort,
  getSortHref,
}: TechniciansTableProps) {
  return (
    <DataTable<AdminTechnicianListItemDto>
      caption="Technicians"
      rows={technicians}
      getRowId={(technician) => technician.id}
      rowHref={(technician) => adminTechnicianPath(technician.id)}
      sort={sort}
      getSortHref={getSortHref}
      columns={columnsFor(timeZone)}
      breakpoint="lg"
    />
  );
}
