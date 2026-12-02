"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { STEP_PATHS } from "@/lib/flow";
import { loadFlow } from "@/lib/flow-storage";
import type { Correction, CorrectionStatus } from "@/lib/corrections";
import { Card, ErrorBanner, SiteHeader } from "@/components/ui";
import { Button } from "@/components/Button";
import { ArrowLeftIcon, ArrowRightIcon, BookIcon, CheckIcon, TrashIcon } from "@/components/icons";

const KEY_STORAGE = "rootplate-admin-key";

function readKey(): string {
  try {
    return sessionStorage.getItem(KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

function request(url: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    headers: { ...init.headers, "x-admin-token": readKey(), "Content-Type": "application/json" },
  });
}

type ListResult = { kind: "ok"; items: Correction[] } | { kind: "auth" } | { kind: "error" };

async function fetchCorrections(): Promise<ListResult> {
  const res = await request("/api/corrections").catch(() => null);
  if (res?.status === 401) return { kind: "auth" };
  if (!res?.ok) return { kind: "error" };
  return { kind: "ok", items: (await res.json()).corrections };
}

export default function CorrectionsPage() {
  const router = useRouter();
  const [items, setItems] = useState<Correction[] | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [tab, setTab] = useState<CorrectionStatus>("pending");
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((r: ListResult) => {
    setNeedsKey(r.kind === "auth");
    setItems(r.kind === "ok" ? r.items : r.kind === "error" ? [] : null);
    setError(r.kind === "error" ? "Could not load corrections. Refresh to try again." : null);
  }, []);

  useEffect(() => {
    fetchCorrections().then(apply);
  }, [apply]);

  async function update(id: string, action: "approve" | "delete") {
    const before = items;
    setItems((prev) =>
      action === "delete"
        ? (prev?.filter((c) => c.id !== id) ?? null)
        : (prev?.map((c) => (c.id === id ? { ...c, status: "approved" } : c)) ?? null),
    );
    const url = `/api/corrections?id=${encodeURIComponent(id)}`;
    const res = await (
      action === "delete"
        ? request(url, { method: "DELETE" })
        : request(url, { method: "PATCH", body: JSON.stringify({ status: "approved" }) })
    ).catch(() => null);
    if (!res?.ok) {
      setItems(before);
      setError(`Could not ${action} that correction. Please try again.`);
    }
  }

  const shown = items?.filter((c) => c.status === tab) ?? [];
  const pendingCount = items?.filter((c) => c.status === "pending").length ?? 0;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full flex-1 animate-rise space-y-6 px-4 pt-8 pb-16 sm:max-w-flow sm:px-0 sm:pt-12">
        <Link
          href="/"
          // Back to the meal in progress, at the step it was on (the start if none).
          onClick={(e) => {
            const step = loadFlow()?.step;
            if (step && step !== "start") {
              e.preventDefault();
              router.push(STEP_PATHS[step]);
            }
          }}
          className="inline-flex items-center gap-1.5 text-small font-medium text-muted hover:text-ink"
        >
          <ArrowLeftIcon className="size-4" />
          Back to analysis
        </Link>
        <div className="space-y-2">
          <h1 className="text-h1">Corrections</h1>
          <p className="leading-relaxed text-muted">
            Food names people have corrected. Approved corrections are shown to the AI on every
            analysis so it recognizes the dishes next time. New ones wait here until you approve
            them.
          </p>
        </div>

        {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

        {needsKey ? (
          <Card>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  sessionStorage.setItem(KEY_STORAGE, keyInput.trim());
                } catch {}
                setKeyInput("");
                fetchCorrections().then((r) => {
                  apply(r);
                  if (r.kind === "auth")
                    setError("That key didn't work. Check the admin key and try again.");
                });
              }}
            >
              <div>
                <p className="text-h3">Admin key required</p>
                <p className="mt-1 text-small text-muted">
                  Only the app owner can review corrections. Enter the admin key set on the server
                  settings.
                </p>
              </div>
              <input
                type="password"
                autoFocus
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Admin key"
                aria-label="Admin key"
                className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/15"
              />
              <Button type="submit" disabled={!keyInput.trim()} className="w-full">
                Unlock
              </Button>
            </form>
          </Card>
        ) : items === null ? (
          <ul className="space-y-3" aria-label="Loading">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-20 animate-pulse rounded-2xl bg-surface-2" />
            ))}
          </ul>
        ) : (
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
                  onClick={() => setTab(t)}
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
                        <span className="text-muted line-through decoration-bad/60">
                          {c.original}
                        </span>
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
                        onClick={() => update(c.id, "approve")}
                        className="inline-flex items-center gap-1 rounded-lg bg-good-soft px-3 py-2 text-small font-semibold text-good transition hover:brightness-95"
                      >
                        <CheckIcon className="size-4" />
                        Approve
                      </button>
                    )}
                    <button
                      onClick={() => update(c.id, "delete")}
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
        )}
      </main>
    </>
  );
}
