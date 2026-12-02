"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { isSendableKey, MIN_ADMIN_KEY_LENGTH } from "@/lib/admin-key";
import { fetchCorrections, saveKey, type ListResult } from "./admin-client";

/** Asks for the admin key and checks it by loading the list (one try at a time). */
export function KeyForm({
  onResult,
  onError,
}: {
  onResult: (r: ListResult) => void;
  onError: (message: string) => void;
}) {
  const [keyInput, setKeyInput] = useState("");
  // A key being checked: one try at a time (each wrong key counts on the server).
  const [checking, setChecking] = useState(false);
  // Focused without scrolling: the form appears when the server answers, which may be
  // after the admin has scrolled elsewhere (autoFocus would jump back to it).
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <Card>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (checking) return;
          const key = keyInput.trim();
          if (!isSendableKey(key)) {
            onError(
              "That key has characters that can't be sent (say, a curly quote or dash). Type it again.",
            );
            return;
          }
          // Too short to be right: not sent, so it doesn't count as a wrong key.
          if (key.length < MIN_ADMIN_KEY_LENGTH) {
            onError(
              `That key is too short: the admin key has at least ${MIN_ADMIN_KEY_LENGTH} characters.`,
            );
            return;
          }
          setChecking(true);
          saveKey(key);
          setKeyInput("");
          fetchCorrections().then((r) => {
            setChecking(false);
            onResult(r);
            if (r.kind === "auth" && !r.message) {
              onError("That key didn't work. Check the admin key and try again.");
            }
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
        <TextField
          label="Admin key"
          ref={inputRef}
          type="password"
          autoComplete="off"
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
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
  );
}
