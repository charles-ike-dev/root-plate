"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Correction } from "@/lib/corrections";
import { Card, ErrorBanner, SiteHeader } from "@/components/ui";
import { ArrowLeftIcon, ArrowRightIcon, BookIcon, TrashIcon } from "@/components/icons";

export default function CorrectionsPage() {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/corrections")
      .then((r) => r.json())
      .then((d) => setItems(d.corrections))
      .catch(() => {
        setItems([]);
        setError("Could not load corrections. Refresh to try again.");
      });
  }, []);

  async function remove(id: string) {
    const before = items;
    setItems((prev) => prev?.filter((c) => c.id !== id) ?? null);
    const res = await fetch(`/api/corrections?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(
      () => null,
    );
    if (!res?.ok) {
      setItems(before);
      setError("Could not delete that correction. Please try again.");
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 animate-rise space-y-6 px-4 pb-16 pt-8 sm:pt-12">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeftIcon className="size-4" />
          Back to analysis
        </Link>
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold tracking-tight">Corrections</h1>
          <p className="leading-relaxed text-muted">
            Food names people have corrected. The AI sees these on every analysis so it recognizes the
            dishes next time. Delete any that are wrong.
          </p>
        </div>

        {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

        {items === null ? (
          <ul className="space-y-3" aria-label="Loading">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-20 animate-pulse rounded-2xl bg-surface-2" />
            ))}
          </ul>
        ) : items.length === 0 ? (
          <Card className="text-center">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
              <BookIcon className="size-6" />
            </span>
            <p className="text-lg font-semibold">No corrections yet</p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
              When you fix a food name on a result, it shows up here and helps the app get it right next time.
            </p>
          </Card>
        ) : (
          <ul className="space-y-3">
            {items.map((c) => (
              <li
                key={c.id}
                className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-muted line-through decoration-bad/60">{c.original}</span>
                    <ArrowRightIcon className="size-4 text-muted" />
                    <span className="font-semibold">{c.corrected}</span>
                  </p>
                  <p className="mt-1 truncate text-xs text-muted">
                    {new Date(c.createdAt).toLocaleDateString(undefined, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                    {c.context && ` · “${c.context.slice(0, 80)}”`}
                  </p>
                </div>
                <button
                  onClick={() => remove(c.id)}
                  aria-label={`Delete correction ${c.original} to ${c.corrected}`}
                  className="rounded-lg p-2 text-muted transition hover:bg-bad-soft hover:text-bad"
                >
                  <TrashIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
