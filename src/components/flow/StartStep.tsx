"use client";

import { useRef, useState } from "react";
import { QUESTIONS } from "@/lib/questions";
import { Button } from "@/components/Button";
import { ErrorBanner } from "@/components/ui";
import { Wordmark } from "@/components/Wordmark";
import {
  ArrowRightIcon,
  CameraIcon,
  CheckIcon,
  ListIcon,
  SparkleIcon,
  Spinner,
  UploadIcon,
} from "@/components/icons";

/** The start screen: add a photo (camera, upload or drop) or answer the questions. */
export function StartStep({
  busy,
  preview,
  error,
  onPick,
  onDismissError,
  onQuestions,
}: {
  busy: string | null;
  preview: string | null;
  error: string | null;
  onPick: (file: File | undefined) => void;
  onDismissError: () => void;
  onQuestions: () => void;
}) {
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const pick = (input: HTMLInputElement) => {
    onPick(input.files?.[0]);
    // So choosing the same file again (say, after an error) still counts as a choice.
    input.value = "";
  };

  return (
    <div className="animate-rise space-y-6">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pick(e.target)}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => pick(e.target)}
      />

      <div className="space-y-3 text-center">
        <Wordmark className="text-wordmark-hero text-brand" />
        <h1 className="text-balance text-h2 sm:text-h1">Good health starts on your plate.</h1>
        <p className="text-balance text-body text-muted">
          Snap a photo and get ingredients, calories and a health score in seconds.
        </p>
      </div>

      <div
        className={`relative overflow-hidden rounded-3xl border-2 border-dashed bg-surface shadow-card transition ${
          dragging ? "border-brand bg-brand-soft" : "border-line-strong"
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!busy) onPick(e.dataTransfer.files[0]);
        }}
      >
        {busy && preview ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Your meal" className="h-72 w-full object-cover" />
            <div className="absolute inset-0 grid place-items-center bg-scrim backdrop-blur-[2px]">
              <div className="flex items-center gap-3 rounded-full bg-surface px-5 py-3 font-semibold shadow-card">
                <Spinner className="size-5 text-brand" />
                {busy}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5 px-6 py-12 text-center">
            <span className="grid size-16 place-items-center rounded-2xl bg-brand-soft text-brand">
              <CameraIcon className="size-8" />
            </span>
            <div>
              <p className="text-h3">Add a photo of your meal</p>
              <p className="mt-1 text-small text-muted">
                <span className="hidden sm:inline">Drag and drop here, or choose a file. </span>
                JPEG, PNG or WebP.
              </p>
            </div>
            {/* data-main-action: what a floating card (the cookie notice) must never cover. */}
            <div
              data-main-action
              className="flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center"
            >
              <Button
                onClick={() => cameraRef.current?.click()}
                icon={<CameraIcon />}
                className="sm:hidden"
              >
                Take a photo
              </Button>
              {/* On phones the camera is the main action, so upload is secondary there. */}
              <Button
                variant="secondary"
                onClick={() => fileRef.current?.click()}
                icon={<UploadIcon />}
                className="sm:hidden"
              >
                Upload a photo
              </Button>
              <Button
                onClick={() => fileRef.current?.click()}
                icon={<UploadIcon />}
                className="max-sm:hidden"
              >
                Upload a photo
              </Button>
            </div>
          </div>
        )}
      </div>

      {error && <ErrorBanner message={error} onClose={onDismissError} />}

      <button
        type="button"
        data-main-action
        disabled={!!busy}
        onClick={onQuestions}
        className="group flex w-full items-center gap-4 rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition hover:border-brand/40 disabled:opacity-50"
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted">
          <ListIcon />
        </span>
        <span className="flex-1">
          <span className="block font-semibold">No photo? Answer a few questions</span>
          <span className="block text-small text-muted">
            Tap through {QUESTIONS.length} quick questions, about a minute
          </span>
        </span>
        <ArrowRightIcon className="size-5 text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" />
      </button>

      <ol
        id="how-it-works"
        aria-label="How it works"
        className="grid scroll-mt-24 grid-cols-3 gap-3 pt-2 text-center text-small"
      >
        {[
          { label: "Snap or describe", Icon: CameraIcon },
          { label: "Confirm the dish", Icon: CheckIcon },
          { label: "Get your breakdown", Icon: SparkleIcon },
        ].map(({ label, Icon }) => (
          <li key={label} className="flex flex-col items-center gap-2 text-muted">
            <span className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink">
              <Icon className="size-4" />
            </span>
            <span className="text-balance leading-snug">{label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
