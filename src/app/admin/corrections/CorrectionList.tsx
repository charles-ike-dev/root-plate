"use client";

import type { Correction, CorrectionStatus } from "@/lib/corrections";
import { formatDate } from "@/lib/format";
import { Card } from "@/components/ui";
import { Button } from "@/components/Button";
import { ArrowRightIcon, BookIcon, CheckIcon, TrashIcon } from "@/components/icons";

/** The tabs (waiting / approved) and the corrections under the chosen one. */
export function CorrectionList({
  items,
  tab,
  onTab,
  onAction,
}: {
  items: Correction[];
  tab: CorrectionStatus;
  onTab: (tab: CorrectionStatus) => void;
  onAction: (id: string, action: "approve" | "delete") => void;
}) {
  const shown = items.filter((c) => c.status === tab);
  const pendingCount = items.filter((c) => c.status === "pending").length;

  return (
    <>
      <div role="group" aria-label="Show" className="flex gap-2">
        {(["pending", "approved"] as const).map((t) => (
          <Button
            key={t}
            aria-pressed={tab === t}
            variant={tab === t ? "secondary" : "ghost"}
            size="small"
            onClick={() => onTab(t)}
            iconEnd={
              t === "pending" &&
              pendingCount > 0 && (
                <span className="rounded-full bg-warn-soft px-2 py-0.5 text-caption font-semibold text-warn">
                  {pendingCount}
                </span>
              )
            }
          >
            {t === "pending" ? "Waiting for review" : "Approved"}
          </Button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Card className="text-center">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
            <BookIcon className="size-6" />
          </span>
          <p className="text-h3">
            {tab === "pending" ? "Nothing to review" : "No approved corrections yet"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-small text-muted">
            When someone fixes a food name, it shows up here for you to approve.
          </p>
        </Card>
      ) : (
        <ul className="space-y-3">
          {shown.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card"
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="text-muted line-through decoration-bad/60">{c.original}</span>
                  <ArrowRightIcon className="size-4 text-muted" label="changed to" />
                  <span className="font-semibold">{c.corrected}</span>
                </p>
                <p className="mt-1 text-caption text-muted">{formatDate(c.createdAt)}</p>
                {/* The whole context (the AI sees its first 200 characters), so nothing is approved unread. */}
                {c.context && (
                  <p className="mt-1 whitespace-pre-wrap break-words text-small text-ink">
                    {c.context}
                  </p>
                )}
              </div>
              {c.status === "pending" && (
                <Button
                  variant="soft"
                  size="small"
                  icon={<CheckIcon />}
                  onClick={() => onAction(c.id, "approve")}
                >
                  Approve
                </Button>
              )}
              <Button
                variant="ghost"
                size="small"
                icon={<TrashIcon />}
                onClick={() => onAction(c.id, "delete")}
                aria-label={`Delete correction ${c.original} to ${c.corrected}`}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
