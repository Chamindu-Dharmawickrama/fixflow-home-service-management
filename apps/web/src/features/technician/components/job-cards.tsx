import { type TechnicianJobListItemDto, WorkOrderStatus } from "@fixflow/shared";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { DateTimeText } from "@/components/ui/date-time-text";
import { ReferenceText } from "@/components/ui/reference-text";
import { StatusBadge } from "@/components/ui/status-badge";
import { VisitWindow } from "@/features/portal/components/job-cards";

import { technicianJobPath } from "../lib/jobs";

/** "1 issue reported", in words and an icon, so it is never told by colour alone. */
export function IssueCountBadge({ count }: { count: number }) {
  if (count === 0) {
    return null;
  }
  return (
    <Badge tone="attention">
      <TriangleAlert aria-hidden="true" />
      {count === 1 ? "1 issue reported" : `${String(count)} issues reported`}
    </Badge>
  );
}

/**
 * One of the technician's jobs as a card: the reference (the link), the status, the service, the
 * customer and town, and the visit on the business's clocks. The whole card is the link's target.
 */
export function TechnicianJobCard({
  job,
  timeZone,
}: {
  job: TechnicianJobListItemDto;
  timeZone: string;
}) {
  return (
    <li className="relative flex flex-col gap-2 rounded-xl border border-border bg-surface p-4 hover:border-border-strong">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link
          href={technicianJobPath(job.id)}
          className="font-medium text-brand underline-offset-4 after:absolute after:inset-0 after:content-[''] hover:underline"
        >
          <ReferenceText reference={job.reference} />{" "}
          <span className="sr-only">for {job.customerName}</span>
        </Link>
        <StatusBadge kind="workOrder" status={job.status} />
        <IssueCountBadge count={job.issueCount} />
      </div>
      <p className="min-w-0 text-base font-medium text-ink [overflow-wrap:anywhere]">
        {job.serviceName}
      </p>
      <p className="min-w-0 text-sm text-ink-secondary [overflow-wrap:anywhere]">
        {job.customerName} · {job.city}
      </p>
      <p className="text-sm text-ink">
        {job.scheduledStart !== null && job.scheduledEnd !== null ? (
          <VisitWindow start={job.scheduledStart} end={job.scheduledEnd} timeZone={timeZone} />
        ) : (
          <span className="text-ink-secondary">No time booked</span>
        )}
      </p>
      {job.status === WorkOrderStatus.IN_PROGRESS && job.startedAt !== null ? (
        <p className="text-sm text-ink-secondary">
          Started <DateTimeText value={job.startedAt} timeZone={timeZone} />
        </p>
      ) : null}
      {job.completedAt === null ? null : (
        <p className="text-sm text-ink-secondary">
          Completed <DateTimeText value={job.completedAt} timeZone={timeZone} />
        </p>
      )}
    </li>
  );
}

/** A list of the technician's job cards. The caller names the list and decides what an empty one says. */
export function TechnicianJobList({
  jobs,
  timeZone,
  label,
}: {
  jobs: readonly TechnicianJobListItemDto[];
  timeZone: string;
  label: string;
}) {
  return (
    <ul aria-label={label} className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {jobs.map((job) => (
        <TechnicianJobCard key={job.id} job={job} timeZone={timeZone} />
      ))}
    </ul>
  );
}
