"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BackToAnalysis } from "@/components/flow/BackToAnalysis";
import type { Correction, CorrectionStatus } from "@/lib/corrections";
import { Card, ErrorBanner } from "@/components/ui";
import { GuestHeader } from "@/components/shell/GuestHeader";
import { Button } from "@/components/Button";
import {
  fetchCorrections,
  forgetKey,
  readKey,
  request,
  serverMessage,
  type ListResult,
} from "./admin-client";
import { KeyForm } from "./KeyForm";
import { CorrectionList } from "./CorrectionList";

const KEY_STOPPED = "The admin key no longer works. Enter it again.";

export default function CorrectionsPage() {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [tab, setTab] = useState<CorrectionStatus>("pending");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Approve/Delete requests still waiting for an answer, how many have started, and
  // whether the list on screen may be wrong (an action failed).
  const inFlight = useRef(0);
  const started = useRef(0);
  const stale = useRef(false);

  const apply = useCallback((r: ListResult) => {
    setNeedsKey(r.kind === "auth");
    // A list that couldn't be loaded shows only the error, not an empty queue.
    setItems(r.kind === "ok" ? r.items : null);
    setFailed(r.kind === "error");
    setError((prev) => {
      if (r.kind === "error") return r.message ?? "Could not load corrections.";
      if (r.kind === "ok") return null;
      // Asking for the key: a late reply without a reason keeps the one already shown
      // (too many wrong keys, the key no longer works).
      return r.message ?? prev;
    });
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
    inFlight.current++;
    started.current++;
    const key = readKey();
    const res = await (
      action === "delete"
        ? request(url, { method: "DELETE" }, key)
        : request(url, { method: "PATCH", body: JSON.stringify({ status: "approved" }) }, key)
    ).catch(() => null);
    inFlight.current--;
    // A refusal of a key replaced since (the admin typed a new one) is just a failure;
    // one already forgotten (another action was refused first) still asks for the key.
    const now = readKey();
    if ((res?.status === 401 || res?.status === 429) && (now === key || now === "")) {
      // The key stopped working (changed on the server, or locked out): ask for it again.
      forgetKey(key);
      stale.current = false; // the key form loads the list again anyway
      const message = res.status === 429 ? await serverMessage(res) : undefined;
      apply({ kind: "auth", message: message ?? KEY_STOPPED });
      return;
    }
    if (!res?.ok) {
      stale.current = true;
      setError(`Could not ${action} that correction. Please try again.`);
    }
    await reloadIfStale();
  }

  /**
   * After a failure, the list as the server has it, once every action has its answer
   * (an earlier reload could miss a delete still on its way). An answer is dropped if
   * an action started while it was on its way: the last action to settle reloads again.
   * A reload that fails shows the key form or the error instead of a list that may be wrong.
   */
  async function reloadIfStale() {
    if (!stale.current || inFlight.current > 0) return;
    stale.current = false;
    const before = started.current;
    const r = await fetchCorrections();
    if (started.current !== before) {
      stale.current = true;
      return reloadIfStale();
    }
    if (r.kind === "ok") setItems(r.items);
    else apply(r.kind === "auth" && !r.message ? { ...r, message: KEY_STOPPED } : r);
  }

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
          <KeyForm onResult={apply} onError={setError} />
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
          <CorrectionList items={items} tab={tab} onTab={setTab} onAction={update} />
        )}
      </main>
    </>
  );
}
