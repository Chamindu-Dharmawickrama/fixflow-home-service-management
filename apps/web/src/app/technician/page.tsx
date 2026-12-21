import type { TechnicianJobListResponse } from "@fixflow/shared";
import { Briefcase } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { PageSkeleton } from "@/features/auth/components/area-skeleton";
import { loadErrorState } from "@/features/catalogue/components/load-error";
import { TechnicianJobList } from "@/features/technician/components/job-cards";
import {
  parsePage,
  TECHNICIAN_COMPLETED_PATH,
  TECHNICIAN_HOME_PATH,
  technicianJobsQuery,
} from "@/features/technician/lib/jobs";
import { serverApiGetEnvelope } from "@/lib/api/server";
import { getPublicSettings } from "@/lib/settings";
import { buildHref, type SearchParamsInput } from "@/lib/url";

export const metadata: Metadata = { title: "My jobs" };

/**
 * Opted out of instant-navigation validation: the area layout redirects a request that has no
 * session, and the validator renders without one, so it is turned away before it reaches this page
 * and can never inspect it. The page still reads its data behind its own `<Suspense>` boundary.
 */
export const instant = false;

/**
 * The jobs the business assigned to the signed-in technician (T28, FR-063, D-120): the visits booked
 * with them and the ones under way, soonest first, on the business's clocks. The API shows a
 * technician only their own jobs.
 */
export default function TechnicianJobsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsInput>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <JobsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function JobsContent({ searchParams }: { searchParams: Promise<SearchParamsInput> }) {
  const params = await searchParams;
  const page = parsePage(params);

  let jobs: TechnicianJobListResponse;
  let timeZone: string;
  try {
    [jobs, { timeZone }] = await Promise.all([
      serverApiGetEnvelope<TechnicianJobListResponse>(
        `/technician/jobs?${technicianJobsQuery("assigned", page)}`,
      ),
      getPublicSettings(),
    ]);
  } catch (error) {
    return loadErrorState({
      error,
      title: "We couldn't load your jobs",
      retryHref: buildHref(TECHNICIAN_HOME_PATH, params),
    });
  }

  return (
    <>
      <PageHeader
        title="My jobs"
        description="The visits the business has booked with you and the work under way, soonest first."
      />

      {jobs.pagination.totalItems === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No jobs assigned to you"
          description="When the business books a visit with you, it appears here and you get a notification."
          action={
            jobs.meta.counts.completed > 0 ? (
              <Link
                href={TECHNICIAN_COMPLETED_PATH}
                className={buttonVariants({ variant: "outline" })}
              >
                View completed jobs
              </Link>
            ) : undefined
          }
        />
      ) : jobs.data.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          There are no jobs on this page. Go back to the first page to see them.
        </p>
      ) : (
        <>
          <TechnicianJobList jobs={jobs.data} timeZone={timeZone} label="Assigned jobs" />
          <Pagination
            page={page}
            pageSize={jobs.pagination.pageSize}
            totalItems={jobs.pagination.totalItems}
            basePath={TECHNICIAN_HOME_PATH}
            searchParams={params}
            itemLabel="assigned jobs"
          />
        </>
      )}
    </>
  );
}
