import {
  WORK_ORDER_UPDATE_KIND_LABELS,
  type WorkOrderUpdateDto,
  WorkOrderUpdateKind,
} from "@fixflow/shared";
import { MessageSquareText, TriangleAlert } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { DateTimeText } from "@/components/ui/date-time-text";
import { cn } from "@/lib/utils";

/** "Progress update" or "Issue reported", in words and an icon, so it is never told by colour alone. */
export function UpdateKindBadge({ kind }: { kind: WorkOrderUpdateKind }) {
  return kind === WorkOrderUpdateKind.ISSUE ? (
    <Badge tone="attention">
      <TriangleAlert aria-hidden="true" />
      {WORK_ORDER_UPDATE_KIND_LABELS[kind]}
    </Badge>
  ) : (
    <Badge tone="info">
      <MessageSquareText aria-hidden="true" />
      {WORK_ORDER_UPDATE_KIND_LABELS[kind]}
    </Badge>
  );
}

/**
 * A technician's progress updates and issue reports on a job, newest first (D-120). Shown to the
 * business on the job page and to the technician on theirs; never to the customer.
 */
export function WorkOrderUpdateList({
  updates,
  timeZone,
  label,
}: {
  updates: readonly WorkOrderUpdateDto[];
  timeZone: string;
  label: string;
}) {
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {updates.map((update) => (
        <li
          key={update.id}
          className={cn(
            "flex flex-col gap-2 rounded-lg border-l-4 bg-surface-muted p-3",
            update.kind === WorkOrderUpdateKind.ISSUE
              ? "border-attention-edge"
              : "border-info-edge",
          )}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <UpdateKindBadge kind={update.kind} />
            <span className="min-w-0 text-xs text-ink-secondary [overflow-wrap:anywhere]">
              {update.author.name} · <DateTimeText value={update.createdAt} timeZone={timeZone} />
            </span>
          </div>
          <p className="whitespace-pre-line text-sm text-ink [overflow-wrap:anywhere]">
            {update.message}
          </p>
        </li>
      ))}
    </ul>
  );
}
