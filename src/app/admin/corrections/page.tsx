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
  request,
  serverMessage,
  type ListResult,
} from "./admin-client";
import { KeyForm } from "./KeyForm";
import { CorrectionList } from "./CorrectionList";

export default function CorrectionsPage() {
  const [items, setItems] = useState<Correction[] | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [tab, setTab] = useState<CorrectionStatus>("pending");
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Approve/Delete requests still waiting for an answer, and whether one of them failed.
  const inFlight = useRef(0);
  const stale = useRef(false);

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
    inFlight.current++;
    const res = await (
      action === "delete"
        ? request(url, { method: "DELETE" })
        : request(url, { method: "PATCH", body: JSON.stringify({ status: "approved" }) })
    ).catch(() => null);
    inFlight.current--;
    if (res?.status === 401 || res?.status === 429) {
      // The key stopped working (changed on the server, or locked out): ask for it again.
      forgetKey();
      const message = res.status === 429 ? await serverMessage(res) : undefined;
      apply({ kind: "auth", message: message ?? "The admin key no longer works. Enter it again." });
      return;
    }
    if (!res?.ok) {
      stale.current = true;
      setError(`Could not ${action} that correction. Please try again.`);
    }
    // After a failure, the list as the server has it, once every action has its answer
    // (an earlier reload could miss a delete still on its way). A reload that fails
    // shows the key form or the error instead of a list that may be wrong.
    if (stale.current && inFlight.current === 0) {
      stale.current = false;
      const r = await fetchCorrections();
      if (r.kind === "ok") setItems(r.items);
      else apply(r);
    }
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
