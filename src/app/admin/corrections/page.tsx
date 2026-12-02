"use client";

import { useCallback, useEffect, useState } from "react";
import { BackToAnalysis } from "@/components/flow/BackToAnalysis";
import type { Correction, CorrectionStatus } from "@/lib/corrections";
import { Card, ErrorBanner } from "@/components/ui";
import { GuestHeader } from "@/components/shell/GuestHeader";
import { Button } from "@/components/Button";
import { ArrowRightIcon, BookIcon, CheckIcon, TrashIcon } from "@/components/icons";

const KEY_STORAGE = "rootplate-admin-key";

/** Only printable ASCII can go in an HTTP header (a pasted curly quote or dash can't). */
const sendable = (key: string) =>
  [...key].every((c) => c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) <= 0x7e);

function readKey(): string {
  try {
    const key = sessionStorage.getItem(KEY_STORAGE) ?? "";
    if (sendable(key)) return key;
    // A key that can't be sent would make every request fail: drop it, ask again.
    sessionStorage.removeItem(KEY_STORAGE);
  } catch {}
  return "";
}

function request(url: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    headers: { ...init.headers, "x-admin-token": readKey(), "Content-Type": "application/json" },
  });
}

type ListResult =
  | { kind: "ok"; items: Correction[] }
  | { kind: "auth"; message?: string }
  | { kind: "error"; message?: string };

/** The server's message for a refused request (too many wrong keys, a bad setup). */
async function serverMessage(res: Response): Promise<string | undefined> {
  const body: { error?: unknown } | null = await res.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : undefined;
}

/** The list, or why it isn't there. Never rejects (a reply that isn't JSON is an error). */
async function fetchCorrections(): Promise<ListResult> {
  try {
    return await loadList();
  } catch {
    return { kind: "error" };
  }
}

async function loadList(): Promise<ListResult> {
  const res = await request("/api/corrections").catch(() => null);
  if (res?.status === 401 || res?.status === 429) {
    // A rejected key isn't kept, so reloading doesn't send it again (and count again).
    // (A 429 only ever answers a wrong key: the right one always works.)
    try {
      sessionStorage.removeItem(KEY_STORAGE);
    } catch {}
    // Too many wrong keys: the key form stays, with the server's message.
    return { kind: "auth", message: res.status === 429 ? await serverMessage(res) : undefined };
  }
  if (!res?.ok) return { kind: "error", message: res ? await serverMessage(res) : undefined };
  return { kind: "ok", items: (await res.json()).corrections };
}

export default function CorrectionsPage() {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [tab, setTab] = useState<CorrectionStatus>("pending");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // A key being checked: one try at a time (each wrong key counts on the server).
  const [checking, setChecking] = useState(false);

  const apply = useCallback((r: ListResult) => {
    setNeedsKey(r.kind === "auth");
    // A list that couldn't be loaded shows only the error, not an empty queue.
    setItems(r.kind === "ok" ? r.items : null);
    setFailed(r.kind === "error");
    setError(
      r.kind === "error"
        ? (r.message ?? "Could not load corrections.")
        : (r.kind === "auth" && r.message) || null,
    );
  }, []);

  useEffect(() => {
    fetchCorrections().then(apply);
  }, [apply]);

  async function update(id: string, action: "approve" | "delete") {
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
    if (res?.status === 401 || res?.status === 429) {
      // The key stopped working (changed on the server, or locked out): ask for it again.
      try {
        sessionStorage.removeItem(KEY_STORAGE);
      } catch {}
      const message = res.status === 429 ? await serverMessage(res) : undefined;
      apply({ kind: "auth", message: message ?? "The admin key no longer works. Enter it again." });
    } else if (!res?.ok) {
      // The list as the server has it, rather than a guess at what came before (other
      // actions may be in flight too).
      fetchCorrections().then((r) => r.kind === "ok" && setItems(r.items));
      setError(`Could not ${action} that correction. Please try again.`);
    }
  }

  const shown = items?.filter((c) => c.status === tab) ?? [];
  const pendingCount = items?.filter((c) => c.status === "pending").length ?? 0;

  return (
    <>
      <GuestHeader />
      <main className="mx-auto w-full flex-1 animate-rise space-y-6 px-4 pt-8 pb-16 sm:max-w-flow sm:px-0 sm:pt-12">
        <BackToAnalysis />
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
                if (checking) return;
                if (!sendable(keyInput.trim())) {
                  setError(
                    "That key has characters that can't be sent (say, a curly quote or dash). Type it again.",
                  );
                  return;
                }
                setChecking(true);
                try {
                  sessionStorage.setItem(KEY_STORAGE, keyInput.trim());
                } catch {}
                setKeyInput("");
                fetchCorrections().then((r) => {
                  setChecking(false);
                  apply(r);
                  if (r.kind === "auth" && !r.message)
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
              <Button
                type="submit"
                disabled={!keyInput.trim()}
                loading={checking}
                loadingLabel="Checking…"
                className="w-full"
              >
                Unlock
              </Button>
            </form>
          </Card>
        ) : failed ? (
          <Card className="space-y-4 text-center">
            <p className="text-small text-muted">The corrections couldn&apos;t be loaded.</p>
            <Button
              variant="secondary"
              onClick={() => {
                // Back to the loading state (one request at a time), then the answer.
                setFailed(false);
                setError(null);
                fetchCorrections().then(apply);
              }}
            >
              Try again
            </Button>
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
