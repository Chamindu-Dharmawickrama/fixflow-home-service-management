import { type TechnicianJobDto, WorkOrderStatus } from "@fixflow/shared";
import { Phone, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DateTimeText } from "@/components/ui/date-time-text";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { PageSkeleton } from "@/features/auth/components/area-skeleton";
import { loadErrorState } from "@/features/catalogue/components/load-error";
import { VisitWindow } from "@/features/portal/components/job-cards";
import { formatAddressLines } from "@/features/portal/lib/format-address";
import { IssueCountBadge } from "@/features/technician/components/job-cards";
import { TechnicianJobActions } from "@/features/technician/components/technician-job-actions";
import { UpdateForm } from "@/features/technician/components/update-form";
import { WorkOrderUpdateList } from "@/features/technician/components/work-order-updates";
import {
  TECHNICIAN_COMPLETED_PATH,
  TECHNICIAN_HOME_PATH,
  technicianJobPath,
} from "@/features/technician/lib/jobs";
import { isApiError } from "@/lib/api";
import { serverApiGet } from "@/lib/api/server";
import { formatTimeZoneName } from "@/lib/formatting";
import { getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Job" };

/**
 * Opted out of instant-navigation validation: the area layout redirects a request that has no
 * session, and the validator renders without one, so it is turned away before it reaches this page
 * and can never inspect it. The page still reads its data behind its own `<Suspense>` boundary.
 */
export const instant = false;

interface JobPageProps {
  params: Promise<{ id: string }>;
}

/**
 * One of the technician's jobs (T28, FR-063, D-120): when and where, who to ask for, the work agreed
 * (without prices), the buttons that start and complete it, and their progress updates and issue
 * reports. The API shows a technician only their own jobs, so another job looks exactly like one
 * that does not exist.
 */
export default function TechnicianJobPage({ params }: JobPageProps) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobContent params={params} />
    </Suspense>
  );
}

/** What the status means for the technician, in one sentence. */
function statusSentence(job: TechnicianJobDto): string {
  switch (job.status) {
    case WorkOrderStatus.SCHEDULED:
      return "Booked with you. Start the job when you begin work on site.";
    case WorkOrderStatus.IN_PROGRESS:
      return "Under way. Add updates as you go, and complete it when the work is done.";
    case WorkOrderStatus.COMPLETED:
      return "Finished. The customer has been told, and the business will send the invoice.";
    case WorkOrderStatus.NEEDS_RESCHEDULING:
      return "Off your schedule: the business is finding a new time. It is no longer booked with you.";
    case WorkOrderStatus.CANCELLED:
      return "Cancelled by the business. No visit will take place.";
    case WorkOrderStatus.PENDING_SCHEDULING:
      return "Not booked yet.";
  }
}

async function JobContent({ params }: JobPageProps) {
  const { id } = await params;

  let job: TechnicianJobDto;
  let timeZone: string;
  try {
    [job, { timeZone }] = await Promise.all([
      serverApiGet<TechnicianJobDto>(`/technician/jobs/${encodeURIComponent(id)}`),
      getPublicSettings(),
    ]);
  } catch (error) {
    // 404 (not there, or not yours) and 422 (not an id) both mean there is nothing to show.
    if (isApiError(error) && (error.status === 404 || error.status === 422)) {
      return (
        <EmptyState
          icon={SearchX}
          titleAs="h1"
          title="We couldn't find that job"
          description="The link may be wrong, or the job may have been given to another technician. Your jobs are in your list."
          action={
            <Link href={TECHNICIAN_HOME_PATH} className={buttonVariants({ variant: "outline" })}>
              View my jobs
            </Link>
          }
        />
      );
    }
    return loadErrorState({
      error,
      title: "We couldn't load this job",
      retryHref: technicianJobPath(id),
    });
  }

  const finished = job.status === WorkOrderStatus.COMPLETED;
  const issueCount = job.updates.filter((update) => update.kind === "ISSUE").length;

  return (
    <>
      <PageHeader
        title={job.reference}
        status={<StatusBadge kind="workOrder" status={job.status} />}
        breadcrumbs={[
          finished
            ? { label: "Completed", href: TECHNICIAN_COMPLETED_PATH }
            : { label: "My jobs", href: TECHNICIAN_HOME_PATH },
          { label: job.reference },
        ]}
        meta={
          <>
            <span className="min-w-0 [overflow-wrap:anywhere]">{job.serviceName}</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{job.customer.name}</span>
            <IssueCountBadge count={issueCount} />
          </>
        }
        actions={<TechnicianJobActions job={job} timeZone={timeZone} />}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle as="h2">Where things stand</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <p className="text-base text-ink">{statusSentence(job)}</p>
              {job.startedAt !== null && job.status !== WorkOrderStatus.SCHEDULED ? (
                <p className="text-sm text-ink-secondary">
                  Started <DateTimeText value={job.startedAt} timeZone={timeZone} />{" "}
                  {formatTimeZoneName(job.startedAt, timeZone)}.
                </p>
              ) : null}
              {job.completedAt !== null ? (
                <p className="text-sm text-ink-secondary">
                  Completed <DateTimeText value={job.completedAt} timeZone={timeZone} />{" "}
                  {formatTimeZoneName(job.completedAt, timeZone)}.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle as="h2">The work</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">
                {job.scopeDescription}
              </p>
              {job.agreedWork.length === 0 ? null : (
                <div className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold text-ink">Agreed with the customer</h3>
                  <ul className="list-disc pl-5 text-sm text-ink">
                    {job.agreedWork.map((line, index) => (
                      <li key={`${String(index)}-${line}`} className="[overflow-wrap:anywhere]">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          {finished ? (
            <Card>
              <CardHeader>
                <CardTitle as="h2">What you told the customer</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">
                  {job.completionNote ?? "No summary was written."}
                </p>
                {job.internalCompletionNote === null ? null : (
                  <div className="rounded-lg border border-border bg-surface-muted p-3 text-sm">
                    <p className="font-medium text-ink">Your note for the business</p>
                    <p className="mt-1 whitespace-pre-line text-ink-secondary [overflow-wrap:anywhere]">
                      {job.internalCompletionNote}
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle as="h2">Updates and issues</CardTitle>
              <CardDescription>
                For you and the business team only. The customer never sees these.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-6">
              <UpdateForm job={job} />
              {job.updates.length === 0 ? (
                <p className="text-sm text-ink-secondary">No updates yet.</p>
              ) : (
                <WorkOrderUpdateList
                  updates={job.updates}
                  timeZone={timeZone}
                  label="Updates on this job"
                />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle as="h2">Visit</CardTitle>
              <CardDescription>Times are shown on {timeZone} clocks.</CardDescription>
            </CardHeader>
            <CardContent>
              <DescriptionList>
                <DescriptionItem term="When">
                  {job.scheduledStart !== null && job.scheduledEnd !== null ? (
                    <VisitWindow
                      start={job.scheduledStart}
                      end={job.scheduledEnd}
                      timeZone={timeZone}
                    />
                  ) : (
                    <span className="text-ink-secondary">No time booked</span>
                  )}
                </DescriptionItem>
                <DescriptionItem term="Where">
                  <address className="not-italic">
                    {formatAddressLines(job.address).map((line) => (
                      <span key={line} className="block [overflow-wrap:anywhere]">
                        {line}
                      </span>
                    ))}
                  </address>
                  {job.address.accessNotes ? (
                    <p className="mt-2 text-ink-secondary">
                      <span className="font-medium text-ink">Access notes:</span>{" "}
                      <span className="whitespace-pre-line [overflow-wrap:anywhere]">
                        {job.address.accessNotes}
                      </span>
                    </p>
                  ) : null}
                </DescriptionItem>
                <DescriptionItem term="Customer">
                  <span className="flex flex-col gap-1">
                    <span className="[overflow-wrap:anywhere]">{job.customer.name}</span>
                    {job.customer.phone === null ? (
                      <span className="text-ink-secondary">No phone number given</span>
                    ) : (
                      <a
                        href={`tel:${job.customer.phone.replace(/[^\d+]/g, "")}`}
                        className="inline-flex items-center gap-1.5 text-brand underline-offset-4 hover:underline"
                      >
                        <Phone aria-hidden="true" className="size-3.5 shrink-0" />
                        {job.customer.phone}
                      </a>
                    )}
                  </span>
                </DescriptionItem>
              </DescriptionList>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
