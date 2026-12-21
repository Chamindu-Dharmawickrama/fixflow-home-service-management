"use client";

import {
  ErrorCode,
  TechnicianJobAction,
  type TechnicianJobDto,
  type TechnicianTransitionBody,
  type TechnicianTransitionResponse,
  WorkOrderAction,
} from "@fixflow/shared";
import { CircleCheck, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/sonner";
import { NOTE_LIMITS, startsEarly } from "@/features/admin/lib/job-lifecycle";
import { apiFetchEnvelope, describeApiError, isApiError } from "@/lib/api";
import { formatDateTime, formatTimeRange, formatTimeZoneName } from "@/lib/formatting/datetime";

export interface TechnicianJobActionsProps {
  job: Pick<
    TechnicianJobDto,
    | "id"
    | "reference"
    | "status"
    | "scheduledStart"
    | "scheduledEnd"
    | "customer"
    | "availableActions"
  >;
  /** The business time zone (IANA), from the settings. */
  timeZone: string;
}

const STALE_MESSAGE =
  "This job was changed by the business, so the page has been reloaded. Check it and try again.";

/**
 * Starting and completing a job, for the technician on it (D-120). The server lists what may be done
 * (`availableActions`); this offers exactly that. Both ask first and say what the customer will see.
 * Completing needs the summary the customer reads, and takes an optional note for the business. A
 * job the business changed meanwhile is reloaded, and nothing is announced as done until the server
 * has said so.
 */
export function TechnicianJobActions({ job, timeZone }: TechnicianJobActionsProps) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"start" | "complete" | null>(null);
  const [earlyHint, setEarlyHint] = useState(false);

  const canStart = job.availableActions.includes(TechnicianJobAction.START);
  const canComplete = job.availableActions.includes(TechnicianJobAction.COMPLETE);
  if (!canStart && !canComplete) {
    return null;
  }

  const change = async (body: Omit<TechnicianTransitionBody, "expectedStatus">) => {
    let response: TechnicianTransitionResponse;
    try {
      response = await apiFetchEnvelope<TechnicianTransitionResponse>(
        `/technician/jobs/${encodeURIComponent(job.id)}/transitions`,
        { method: "POST", body: { ...body, expectedStatus: job.status } },
      );
    } catch (caught) {
      if (isApiError(caught) && (caught.status === 404 || caught.status === 409)) {
        router.refresh();
      }
      const message =
        isApiError(caught) && caught.code === ErrorCode.STALE_STATE
          ? STALE_MESSAGE
          : describeApiError(caught);
      throw new Error(message, { cause: caught });
    }
    router.refresh();
    return response;
  };

  const customerName = job.customer.name;
  const scheduledFor =
    job.scheduledStart === null || job.scheduledEnd === null
      ? null
      : `${formatDateTime(job.scheduledStart, timeZone)} to ${formatTimeRange(
          job.scheduledStart,
          job.scheduledEnd,
          timeZone,
        )} ${formatTimeZoneName(job.scheduledStart, timeZone)}`;

  return (
    <>
      {canStart ? (
        <Button
          onClick={() => {
            setEarlyHint(startsEarly(job.scheduledStart, new Date().getTime()));
            setDialog("start");
          }}
        >
          <Play aria-hidden="true" />
          Start job
        </Button>
      ) : null}
      {canComplete ? (
        <Button onClick={() => setDialog("complete")}>
          <CircleCheck aria-hidden="true" />
          Complete job
        </Button>
      ) : null}

      <ConfirmDialog
        open={dialog === "start"}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title={`Start ${job.reference}?`}
        consequence={
          <div className="flex flex-col gap-3">
            <p>
              The job becomes In progress and the time you start is recorded. {customerName} sees
              &ldquo;In progress&rdquo; on their job page. They are not sent a message.
            </p>
            {earlyHint && scheduledFor !== null ? (
              <p
                role="note"
                className="rounded-lg bg-attention-soft p-3 font-medium text-attention"
              >
                This visit is booked for {scheduledFor}, which is later than now. You can still
                start it; the start recorded is the moment you confirm.
              </p>
            ) : null}
          </div>
        }
        confirmLabel="Start job"
        cancelLabel="Not yet"
        onConfirm={async () => {
          const { meta } = await change({ action: WorkOrderAction.START });
          if (meta.startedBeforeSchedule) {
            toast.warning(`${job.reference} was started before its booked time`, {
              description: "The start is recorded as now.",
            });
          } else {
            toast.success(`${job.reference} is in progress`, {
              description: "Add progress updates as you go.",
            });
          }
        }}
      />

      <ConfirmDialog
        open={dialog === "complete"}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title={`Complete ${job.reference}?`}
        consequence={
          <div className="flex flex-col gap-2">
            <p>
              The job is marked completed and cannot be changed afterwards. {customerName} is told
              in their portal and by email, and reads the summary below on their job page.
            </p>
            <p>The business is told too, so it can send the invoice.</p>
          </div>
        }
        confirmLabel="Complete job"
        reason={{
          label: "Completion summary for the customer",
          minLength: NOTE_LIMITS.completionSummary.minLength,
          maxLength: NOTE_LIMITS.completionSummary.maxLength,
          description:
            "What was done, parts replaced, any advice. The customer reads this on their job page.",
        }}
        secondary={{
          label: "Note for the business (optional)",
          maxLength: NOTE_LIMITS.internalNote.maxLength,
          description: "Only the business team sees this. It is never shown to the customer.",
        }}
        onConfirm={async (completionNote, internalNote) => {
          await change({
            action: WorkOrderAction.COMPLETE,
            ...(completionNote !== undefined && { completionNote }),
            ...(internalNote !== undefined && { internalNote }),
          });
          toast.success(`${job.reference} is complete`, {
            description: `${customerName} and the business are told.`,
          });
        }}
      />
    </>
  );
}
