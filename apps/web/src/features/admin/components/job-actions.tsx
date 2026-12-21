"use client";

import {
  type AdminWorkOrderDto,
  ErrorCode,
  type TransitionWorkOrderBody,
  WorkOrderAction,
  type WorkOrderTransitionResponse,
} from "@fixflow/shared";
import {
  Ban,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  ChevronDown,
  CircleCheck,
  Play,
  Receipt,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { MAIN_CONTENT_ID } from "@/components/layout/skip-link";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/sonner";
import { apiFetchEnvelope, describeApiError, isApiError } from "@/lib/api";

import { adminInvoicePath } from "../lib/invoices";
import {
  JOB_ACTION_LABELS,
  layoutJobActions,
  type LifecycleAction,
  NOTE_LIMITS,
} from "../lib/job-lifecycle";
import { adminJobPath } from "../lib/jobs";
import { CreateInvoiceButton } from "./create-invoice-button";
import { ScheduleDialog } from "./schedule-dialog";

export interface JobActionsProps {
  job: Pick<
    AdminWorkOrderDto,
    | "id"
    | "reference"
    | "status"
    | "scheduledStart"
    | "scheduledEnd"
    | "technician"
    | "customer"
    | "invoice"
    | "availableActions"
    | "request"
  >;
  /** The business time zone (IANA), from the settings. */
  timeZone: string;
  /** The address asked for the dialog to be open (a job just made from a quotation lands this way). */
  openSchedule: boolean;
}

const STALE_MESSAGE =
  "Someone else changed this job, so the page has been reloaded. Check it and try again.";

/** The sentence for a failed change; a job that moved on says so in words the person can act on. */
function describeChangeError(caught: unknown): string {
  return isApiError(caught) && caught.code === ErrorCode.STALE_STATE
    ? STALE_MESSAGE
    : describeApiError(caught);
}

const ACTION_ICONS = {
  [WorkOrderAction.SCHEDULE]: CalendarPlus,
  [WorkOrderAction.RESCHEDULE]: CalendarClock,
  [WorkOrderAction.START]: Play,
  [WorkOrderAction.COMPLETE]: CircleCheck,
  [WorkOrderAction.MARK_NEEDS_RESCHEDULING]: CalendarX,
  [WorkOrderAction.CANCEL]: Ban,
  [WorkOrderAction.CREATE_INVOICE]: Receipt,
} as const;

/**
 * The buttons on a job's page (D-24, D-43). The server names what may be done (`availableActions`);
 * this offers exactly that and nothing else: giving the job a time is the main button, and "Needs
 * rescheduling" and "Cancel job" are behind "More actions". Starting and completing a job are the
 * technician's, on their own pages (D-120). Every lifecycle action asks first, says what will happen to the customer, and
 * keeps what was typed if the server refuses. Nothing is announced as done until the server has said
 * so; a job that someone else changed meanwhile is reloaded behind the dialog so the page tells the
 * truth.
 */
export function JobActions({ job, timeZone, openSchedule }: JobActionsProps) {
  const router = useRouter();
  const { primary, menu } = layoutJobActions(job.availableActions);
  const canReschedule = job.availableActions.includes(WorkOrderAction.RESCHEDULE);
  const canSchedule = canReschedule || job.availableActions.includes(WorkOrderAction.SCHEDULE);

  const [scheduleOpen, setScheduleOpen] = useState(openSchedule && canSchedule);
  const [dialog, setDialog] = useState<LifecycleAction | null>(null);
  const scheduleButton = useRef<HTMLButtonElement>(null);

  // Managed focus. A menu item opens a dialog as the menu closes, so the menu must not take focus
  // back; and when a change removes the control that had focus (the main button goes), focus moves to
  // the page rather than being lost.
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const openingDialogFromMenu = useRef(false);
  const checkFocusOnUpdate = useRef(false);

  useEffect(() => {
    if (!checkFocusOnUpdate.current) return;
    checkFocusOnUpdate.current = false;
    const focused = document.activeElement;
    if (focused === null || focused === document.body || !focused.isConnected) {
      document.getElementById(MAIN_CONTENT_ID)?.focus();
    }
  }, [job.status, job.availableActions]);

  /** Sends the change. A job that has moved on is reloaded, so the page and the buttons catch up. */
  const change = async (
    body: Omit<TransitionWorkOrderBody, "expectedStatus">,
  ): Promise<WorkOrderTransitionResponse> => {
    let response: WorkOrderTransitionResponse;
    try {
      response = await apiFetchEnvelope<WorkOrderTransitionResponse>(
        `/admin/work-orders/${encodeURIComponent(job.id)}/transitions`,
        { method: "POST", body: { ...body, expectedStatus: job.status } },
      );
    } catch (caught) {
      if (isApiError(caught) && (caught.status === 404 || caught.status === 409)) {
        router.refresh();
      }
      throw new Error(describeChangeError(caught), { cause: caught });
    }
    checkFocusOnUpdate.current = true;
    router.refresh();
    return response;
  };

  const closeSchedule = (next: boolean) => {
    setScheduleOpen(next);
    // The address that opened the dialog is not the page's address any more.
    if (!next && openSchedule) {
      router.replace(adminJobPath(job.id), { scroll: false });
    }
  };

  const closeDialog = (open: boolean) => {
    if (open) return;
    setDialog(null);
    // The menu item that opened the dialog is gone; the menu's own button is the next best place.
    if (openingDialogFromMenu.current) {
      setTimeout(() => menuTriggerRef.current?.focus(), 0);
    }
  };

  const choose = (action: WorkOrderAction, fromMenu: boolean) => {
    if (action === WorkOrderAction.SCHEDULE || action === WorkOrderAction.RESCHEDULE) {
      setScheduleOpen(true);
      return;
    }
    if (action !== WorkOrderAction.MARK_NEEDS_RESCHEDULING && action !== WorkOrderAction.CANCEL) {
      return;
    }
    openingDialogFromMenu.current = fromMenu;
    setDialog(action);
  };

  // A completed job is invoiced (T20): the one action it has, or a way to the invoice it already has.
  const canCreateInvoice = job.availableActions.includes(WorkOrderAction.CREATE_INVOICE);
  const invoiceLink = canCreateInvoice ? null : job.invoice;

  if (primary === undefined && menu.length === 0 && !canCreateInvoice && invoiceLink === null) {
    return null;
  }

  const PrimaryIcon = primary === undefined ? null : ACTION_ICONS[primary];
  const customerName = job.customer.name;

  return (
    <>
      {canCreateInvoice ? (
        <CreateInvoiceButton jobId={job.id} jobReference={job.reference} />
      ) : null}

      {invoiceLink === null ? null : (
        <Link
          href={adminInvoicePath(invoiceLink.id)}
          className={buttonVariants({ variant: "outline" })}
        >
          {invoiceLink.invoiceNumber === null
            ? "View draft invoice"
            : `View invoice ${invoiceLink.invoiceNumber}`}
        </Link>
      )}

      {primary === undefined || PrimaryIcon === null ? null : (
        <Button
          ref={
            primary === WorkOrderAction.SCHEDULE || primary === WorkOrderAction.RESCHEDULE
              ? scheduleButton
              : undefined
          }
          onClick={() => choose(primary, false)}
        >
          <PrimaryIcon aria-hidden="true" />
          {JOB_ACTION_LABELS[primary]}
        </Button>
      )}

      {menu.length === 0 ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button ref={menuTriggerRef} variant="outline">
              More actions
              <ChevronDown aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            onCloseAutoFocus={(event) => {
              if (openingDialogFromMenu.current) {
                event.preventDefault();
              }
            }}
          >
            {menu.map((action) => {
              const Icon = ACTION_ICONS[action];
              return (
                <DropdownMenuItem
                  key={action}
                  destructive={action === WorkOrderAction.CANCEL}
                  onSelect={() => choose(action, true)}
                >
                  <Icon aria-hidden="true" />
                  {JOB_ACTION_LABELS[action]}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {canSchedule ? (
        <ScheduleDialog
          open={scheduleOpen}
          onOpenChange={closeSchedule}
          rescheduling={canReschedule}
          timeZone={timeZone}
          returnFocusTo={scheduleButton}
          job={{
            id: job.id,
            reference: job.reference,
            status: job.status,
            scheduledStart: job.scheduledStart,
            scheduledEnd: job.scheduledEnd,
            technicianId: job.technician?.id ?? null,
            customerName,
            preference: { date: job.request.preferredDate, window: job.request.preferredWindow },
          }}
          onScheduled={(saved) => {
            closeSchedule(false);
            toast.success(
              canReschedule
                ? `${saved.reference} was rescheduled`
                : `${saved.reference} is scheduled`,
              {
                description: `${customerName} is told the date and time by notification and email.`,
              },
            );
            router.refresh();
          }}
          onStale={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={dialog === WorkOrderAction.MARK_NEEDS_RESCHEDULING}
        onOpenChange={closeDialog}
        title={`${job.reference} needs a new time?`}
        consequence={
          <div className="flex flex-col gap-2">
            <p>
              The booked time is released, so the technician is free for it, and the job moves to
              Needs rescheduling until you book a new one. {customerName} is told we need to find a
              new time, in their portal and by email, and the technician is told it is off their
              schedule.
            </p>
            <p>
              They read only the message you write below, or a short standard line if you leave it
              empty. Your reason stays inside the business.
            </p>
          </div>
        }
        confirmLabel="Mark as needing a new time"
        cancelLabel="Keep the booking"
        reason={{
          label: "Reason (internal)",
          minLength: NOTE_LIMITS.needsReschedulingReason.minLength,
          maxLength: NOTE_LIMITS.needsReschedulingReason.maxLength,
          description: "Only your team sees this.",
        }}
        secondary={{
          label: "Message to the customer",
          maxLength: NOTE_LIMITS.customerMessage.maxLength,
          description: "Optional. The customer reads this in the email.",
        }}
        onConfirm={async (reason, customerMessage) => {
          await change({
            action: WorkOrderAction.MARK_NEEDS_RESCHEDULING,
            ...(reason !== undefined && { reason }),
            ...(customerMessage !== undefined && { customerMessage }),
          });
          toast.success(`${job.reference} needs a new time`, {
            description: "Book one with Schedule when you have agreed it.",
          });
        }}
      />

      <ConfirmDialog
        open={dialog === WorkOrderAction.CANCEL}
        onOpenChange={closeDialog}
        title={`Cancel ${job.reference}?`}
        consequence={
          <div className="flex flex-col gap-2">
            <p>
              The job is closed and cannot be reopened. Any booked time is released. {customerName}{" "}
              is told it was cancelled, in their portal and by email, and a booked technician is
              told too.
            </p>
            <p>
              They read only the message you write below, or a short standard line if you leave it
              empty. Your reason stays inside the business.
            </p>
          </div>
        }
        confirmLabel="Cancel job"
        cancelLabel="Keep job"
        destructive
        reason={{
          label: "Reason (internal)",
          minLength: NOTE_LIMITS.cancelReason.minLength,
          maxLength: NOTE_LIMITS.cancelReason.maxLength,
          description: "Only your team sees this.",
        }}
        secondary={{
          label: "Message to the customer",
          maxLength: NOTE_LIMITS.customerMessage.maxLength,
          description: "Optional. The customer reads this in the email.",
        }}
        onConfirm={async (reason, customerMessage) => {
          await change({
            action: WorkOrderAction.CANCEL,
            ...(reason !== undefined && { reason }),
            ...(customerMessage !== undefined && { customerMessage }),
          });
          toast.success(`${job.reference} was cancelled`, {
            description: "It stays in the history with your reason.",
          });
        }}
      />
    </>
  );
}
