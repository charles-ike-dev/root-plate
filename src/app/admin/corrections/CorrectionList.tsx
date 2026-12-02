"use client";

import type { Correction, CorrectionStatus } from "@/lib/corrections";
import { Card } from "@/components/ui";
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
      <div
        role="tablist"
        className="inline-flex rounded-xl bg-surface-2 p-1 text-small font-semibold"
      >
        {(["pending", "approved"] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => onTab(t)}
            className={`rounded-lg px-4 py-2 transition ${
              tab === t ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {t === "pending" ? "Waiting for review" : "Approved"}
            {t === "pending" && pendingCount > 0 && (
              <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-caption font-semibold text-warn">
                {pendingCount}
              </span>
            )}
          </button>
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
                  <ArrowRightIcon className="size-4 text-muted" />
                  <span className="font-semibold">{c.corrected}</span>
                </p>
                <p className="mt-1 truncate text-caption text-muted">
                  {new Date(c.createdAt).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                  {c.context && ` · “${c.context.slice(0, 80)}”`}
                </p>
              </div>
              {c.status === "pending" && (
                <button
                  onClick={() => onAction(c.id, "approve")}
                  className="inline-flex items-center gap-1 rounded-lg bg-good-soft px-3 py-2 text-small font-semibold text-good transition hover:brightness-95"
                >
                  <CheckIcon className="size-4" />
                  Approve
                </button>
              )}
              <button
                onClick={() => onAction(c.id, "delete")}
                aria-label={`Delete correction ${c.original} to ${c.corrected}`}
                className="rounded-lg p-2 text-muted transition hover:bg-bad-soft hover:text-bad"
              >
                <TrashIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
