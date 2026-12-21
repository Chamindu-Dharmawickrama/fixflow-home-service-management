import type { TechnicianJobListResponse } from "@fixflow/shared";
import { CircleCheck } from "lucide-react";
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

export const metadata: Metadata = { title: "Completed jobs" };

/**
 * Opted out of instant-navigation validation: the area layout redirects a request that has no
 * session, and the validator renders without one, so it is turned away before it reaches this page
 * and can never inspect it. The page still reads its data behind its own `<Suspense>` boundary.
 */
export const instant = false;

/** The jobs the signed-in technician finished, most recent first (T28, D-120). */
export default function TechnicianCompletedPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsInput>;
}) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <CompletedContent searchParams={searchParams} />
    </Suspense>
  );
}

async function CompletedContent({ searchParams }: { searchParams: Promise<SearchParamsInput> }) {
  const params = await searchParams;
  const page = parsePage(params);

  let jobs: TechnicianJobListResponse;
  let timeZone: string;
  try {
    [jobs, { timeZone }] = await Promise.all([
      serverApiGetEnvelope<TechnicianJobListResponse>(
        `/technician/jobs?${technicianJobsQuery("completed", page)}`,
      ),
      getPublicSettings(),
    ]);
  } catch (error) {
    return loadErrorState({
      error,
      title: "We couldn't load your completed jobs",
      retryHref: buildHref(TECHNICIAN_COMPLETED_PATH, params),
    });
  }

  return (
    <>
      <PageHeader
        title="Completed jobs"
        description="The work you have finished, most recent first, with what you told the customer."
      />

      {jobs.pagination.totalItems === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="No completed jobs yet"
          description="When you complete a job, it moves here from your list of jobs."
          action={
            <Link href={TECHNICIAN_HOME_PATH} className={buttonVariants({ variant: "outline" })}>
              View my jobs
            </Link>
          }
        />
      ) : jobs.data.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          There are no jobs on this page. Go back to the first page to see them.
        </p>
      ) : (
        <>
          <TechnicianJobList jobs={jobs.data} timeZone={timeZone} label="Completed jobs" />
          <Pagination
            page={page}
            pageSize={jobs.pagination.pageSize}
            totalItems={jobs.pagination.totalItems}
            basePath={TECHNICIAN_COMPLETED_PATH}
            searchParams={params}
            itemLabel="completed jobs"
          />
        </>
      )}
    </>
  );
}
