"use client";

import {
  type CreateWorkOrderUpdateBody,
  TechnicianJobAction,
  type TechnicianJobDto,
  WORK_ORDER_UPDATE_RULES,
  WorkOrderUpdateKind,
} from "@fixflow/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { MessageSquarePlus, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { FormAlert } from "@/components/forms/form-alert";
import { applyApiFieldErrors } from "@/components/forms/form-errors";
import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, describeApiError, isApiError } from "@/lib/api";

import { updateFormSchema, type UpdateFormValues } from "../lib/jobs";

export interface UpdateFormProps {
  job: Pick<TechnicianJobDto, "id" | "availableActions">;
}

const EMPTY: UpdateFormValues = { message: "" };

/**
 * Writing on a job (D-120): a progress update while it is under way, or an issue the business should
 * know about (a missing part, no access, a bigger problem than agreed). One text box and two buttons,
 * each saying what it sends; before the job is started only an issue can be reported. Issues go to
 * every admin as a notification. The customer reads neither. Nothing can be edited afterwards.
 */
export function UpdateForm({ job }: UpdateFormProps) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState<WorkOrderUpdateKind | null>(null);
  const form = useForm<UpdateFormValues>({
    resolver: zodResolver(updateFormSchema),
    defaultValues: EMPTY,
    mode: "onTouched",
    shouldFocusError: true,
  });

  const canProgress = job.availableActions.includes(TechnicianJobAction.ADD_PROGRESS);
  const canIssue = job.availableActions.includes(TechnicianJobAction.REPORT_ISSUE);
  if (!canProgress && !canIssue) {
    return null;
  }

  const send = (kind: WorkOrderUpdateKind) =>
    form.handleSubmit(async (values) => {
      setFormError(null);
      setSending(kind);
      const body: CreateWorkOrderUpdateBody = { kind, message: values.message.trim() };
      try {
        await apiFetch(`/technician/jobs/${encodeURIComponent(job.id)}/updates`, {
          method: "POST",
          body,
        });
        toast.success(
          kind === WorkOrderUpdateKind.ISSUE
            ? "Issue reported to the business"
            : "Progress update added",
        );
        form.reset(EMPTY);
        router.refresh();
      } catch (error) {
        if (isApiError(error) && error.fieldErrors !== undefined) {
          applyApiFieldErrors(form.setError, error.fieldErrors);
        } else {
          setFormError(describeApiError(error));
        }
        if (isApiError(error) && (error.status === 404 || error.status === 409)) {
          router.refresh();
        }
      } finally {
        setSending(null);
      }
    });

  const busy = sending !== null;

  return (
    <form
      noValidate
      aria-label={canProgress ? "Add an update" : "Report an issue"}
      onSubmit={(event) => {
        event.preventDefault();
        void send(canProgress ? WorkOrderUpdateKind.PROGRESS : WorkOrderUpdateKind.ISSUE)(event);
      }}
      className="flex flex-col gap-4"
    >
      {formError !== null ? <FormAlert tone="error">{formError}</FormAlert> : null}

      <FormField
        control={form.control}
        name="message"
        label={canProgress ? "What happened?" : "What is the problem?"}
        description={
          canProgress
            ? "Progress updates stay with your team. Report an issue when the business needs to act."
            : "Before you start, you can tell the business about a problem: a missing part, no access, a change of plan."
        }
        required
      >
        {(field) => (
          <Textarea
            {...field}
            maxLength={WORK_ORDER_UPDATE_RULES.message.maxLength}
            showCount
            disabled={busy}
            placeholder={
              canProgress
                ? "For example: old capacitor removed, waiting for the system to cool down."
                : "For example: the outdoor unit is behind a locked gate and nobody answers."
            }
          />
        )}
      </FormField>

      <div className="flex flex-wrap gap-3">
        {canProgress ? (
          <Button
            type="submit"
            disabled={busy}
            loading={sending === WorkOrderUpdateKind.PROGRESS}
            loadingText="Adding update…"
          >
            <MessageSquarePlus aria-hidden="true" />
            Add progress update
          </Button>
        ) : null}
        {canIssue ? (
          <Button
            type={canProgress ? "button" : "submit"}
            variant={canProgress ? "outline" : "primary"}
            disabled={busy}
            loading={sending === WorkOrderUpdateKind.ISSUE}
            loadingText="Reporting…"
            onClick={
              canProgress
                ? (event) => {
                    void send(WorkOrderUpdateKind.ISSUE)(event);
                  }
                : undefined
            }
          >
            <TriangleAlert aria-hidden="true" />
            Report an issue
          </Button>
        ) : null}
      </div>
    </form>
  );
}
