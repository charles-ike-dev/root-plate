"use client";

import { useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import type { Analysis, Detection, FixResult, NameFix } from "@/lib/schema";
import { QUESTIONS, answerText, buildDescription, type Answers } from "@/lib/questions";
import { resizeImage } from "@/lib/resize-image";
import { PHOTO_ERRORS, photoProblem } from "@/lib/photo-rules";
import { ResultCard } from "@/components/ResultCard";
import { Disclaimer } from "@/components/Disclaimer";
import { Questionnaire } from "@/components/Questionnaire";
import { Card, ErrorBanner, SiteHeader } from "@/components/ui";
import { Button } from "@/components/Button";
import { Wordmark } from "@/components/Wordmark";
import {
  ArrowRightIcon,
  CameraIcon,
  CheckIcon,
  ListIcon,
  PencilIcon,
  SparkleIcon,
  Spinner,
  UploadIcon,
} from "@/components/icons";

/**
 * Flow:
 *   start ─ photo ─▶ confirm ─ yes ─────────────────▶ result
 *     │                 └─ no ─▶ questions ─▶ review ─▶ result
 *     └─ no photo ──────────────▶ questions ─▶ review ─▶ result
 */
type Step = "start" | "confirm" | "questions" | "review" | "result";

// Icons on the start screen, fetched early so their buttons don't paint without them.
// crossOrigin matches the CORS-mode request a CSS mask makes, so the preload is reused.
const START_ICONS = ["camera", "upload", "list", "arrow-right", "check", "sparkle", "info"];

export default function Home() {
  for (const name of START_ICONS) {
    preload(`/icons/${name}.svg`, { as: "image", type: "image/svg+xml", crossOrigin: "anonymous" });
  }
  const [step, setStep] = useState<Step>("start");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [detection, setDetection] = useState<Detection | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [questionStart, setQuestionStart] = useState(0);
  const [description, setDescription] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Shown after a re-analysis with corrected names: only "saved" when the server saved them.
  const [correctionNote, setCorrectionNote] = useState<
    "saved" | "partly-saved" | "not-saved" | null
  >(null);
  // Name fixes the server has saved for this meal, so a retry doesn't send them twice.
  const savedFixes = useRef(new Set<string>());
  const sameFixes = useRef(new Set<string>());
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  function reset() {
    if (preview) URL.revokeObjectURL(preview);
    setStep("start");
    setImage(null);
    setPreview(null);
    setDetection(null);
    setAnswers({});
    setQuestionStart(0);
    setDescription("");
    setAnalysis(null);
    setError(null);
    setCorrectionNote(null);
    savedFixes.current.clear();
    sameFixes.current.clear();
    if (fileRef.current) fileRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  }

  async function post<T>(url: string, body: FormData | object): Promise<T> {
    const res = await fetch(url, {
      method: "POST",
      ...(body instanceof FormData
        ? { body }
        : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
    return data as T;
  }

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setError(null);
    // Resize first: it also converts readable images of other types (HEIC, AVIF, a GIF's
    // first frame) to JPEG. Then check, so a photo that can't be used is never uploaded.
    let small: File;
    try {
      small = await resizeImage(file);
    } catch {
      setError(photoProblem({ type: file.type, size: 0 }) ?? PHOTO_ERRORS.unreadable);
      return;
    }
    const problem = photoProblem(small);
    if (problem) {
      setError(problem);
      return;
    }
    setImage(small);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(small);
    });
    setBusy("Looking at your photo…");
    try {
      const form = new FormData();
      form.set("image", small);
      const { detection } = await post<{ detection: Detection }>("/api/describe", form);
      setDetection(detection);
      setStep(detection.isFood ? "confirm" : "start");
      if (!detection.isFood)
        setError(
          "We couldn't find any food in that photo. Try another one or answer our questions.",
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  async function analyze(text: string, nameFixes?: NameFix[]) {
    setBusy(nameFixes ? "Re-analyzing…" : "Analyzing your meal…");
    setError(null);
    try {
      let note: typeof correctionNote = null;
      if (nameFixes?.length) {
        // Saving the correction for others is best effort: this re-analysis passes the
        // names directly, so a failed save must not block it. Fixes saved in an earlier
        // try (say the analysis failed) aren't sent twice. The server trims and ignores
        // case, and so does this key.
        const fixKey = (f: NameFix) => `${f.original.trim()}=>${f.corrected.trim()}`.toLowerCase();
        const unsaved = nameFixes.filter(
          (f) => !savedFixes.current.has(fixKey(f)) && !sameFixes.current.has(fixKey(f)),
        );
        if (unsaved.length) {
          await post<{ saved: number; refused?: number; results?: FixResult[] }>(
            "/api/corrections",
            { fixes: unsaved, context: text },
          ).then(
            (r) => {
              const results =
                r.results ?? unsaved.map(() => (r.saved > 0 && !r.refused ? "saved" : "refused"));
              results.forEach((res, i) => {
                if (res === "saved") savedFixes.current.add(fixKey(unsaved[i]));
                // The same name twice: nothing to save or resend, and nothing to thank for.
                if (res === "same") sameFixes.current.add(fixKey(unsaved[i]));
              });
            },
            (err) => console.warn("The correction was not saved for other users:", err),
          );
        }
        // Say what happened to all the real fixes for this meal, not only this request.
        const real = nameFixes.filter((f) => !sameFixes.current.has(fixKey(f)));
        const done = real.filter((f) => savedFixes.current.has(fixKey(f))).length;
        if (real.length) {
          note = done === real.length ? "saved" : done > 0 ? "partly-saved" : "not-saved";
        }
      }
      const form = new FormData();
      form.set("text", text);
      if (image) form.set("image", image);
      if (nameFixes?.length) form.set("nameFixes", JSON.stringify(nameFixes));
      const { analysis } = await post<{ analysis: Analysis }>("/api/analyze", form);
      setAnalysis(analysis);
      setCorrectionNote(note);
      setStep("result");
    } catch (e) {
      // The note describes the result on screen, which this failed try didn't change.
      setCorrectionNote(null);
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  async function analyzeFromAnswers() {
    // The user rejected the photo detection and named the dish: remember it.
    const dish = answers.dish?.other.trim();
    if (detection?.isFood && dish) {
      const original = detection.foods.map((f) => f.name).join(" + ");
      if (original && original.toLowerCase() !== dish.toLowerCase()) {
        await post("/api/corrections", {
          fixes: [{ original, corrected: dish }],
          context: description,
        }).catch(() => {});
      }
    }
    await analyze(description);
  }

  function openQuestions(start = 0) {
    setQuestionStart(start);
    setStep("questions");
  }

  // A full-screen wait while the meal is analyzed (re-analysis keeps the result visible).
  const analyzing = !!busy && (step === "confirm" || step === "review");

  return (
    <>
      <SiteHeader onHome={busy ? undefined : reset} />
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-4 pb-16 pt-8 sm:pt-12">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => pickImage(e.target.files?.[0])}
        />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => pickImage(e.target.files?.[0])}
        />

        {step === "start" && (
          <div className="animate-rise space-y-6">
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
                if (!busy) pickImage(e.dataTransfer.files[0]);
              }}
            >
              {busy && preview ? (
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={preview} alt="Your meal" className="h-72 w-full object-cover" />
                  <div className="absolute inset-0 grid place-items-center bg-black/40 backdrop-blur-[2px]">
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
                      <span className="hidden sm:inline">
                        Drag and drop here, or choose a file.{" "}
                      </span>
                      JPEG, PNG or WebP.
                    </p>
                  </div>
                  <div className="flex w-full max-w-sm flex-col gap-2 sm:flex-row sm:justify-center">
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

            {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

            <button
              type="button"
              disabled={!!busy}
              onClick={() => {
                reset();
                openQuestions();
              }}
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

            <ol className="grid grid-cols-3 gap-3 pt-2 text-center text-small">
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
        )}

        {analyzing && (
          <Card className="animate-rise space-y-5 text-center">
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="mx-auto h-40 w-40 rounded-2xl object-cover" />
            )}
            <div className="flex flex-col items-center gap-3">
              <Spinner className="size-8 text-brand" />
              <p className="text-h3">{busy}</p>
              <p className="max-w-sm text-balance text-small text-muted">
                Breaking it into ingredients and estimating portions. This usually takes 10 to 30
                seconds.
              </p>
            </div>
          </Card>
        )}

        {step === "confirm" && detection && !analyzing && (
          <Card className="animate-rise space-y-6">
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt="Your meal"
                className="max-h-80 w-full rounded-2xl object-cover"
              />
            )}
            <div className="space-y-3">
              <p className="text-small font-medium text-muted">We think this is</p>
              <div className="flex flex-wrap gap-2">
                {detection.foods.map((f, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-brand-soft px-3.5 py-1.5 font-semibold text-brand-strong"
                  >
                    {f.name}
                  </span>
                ))}
              </div>
              <p className="leading-relaxed text-muted">{detection.description}</p>
            </div>
            <div className="space-y-3 border-t border-line pt-5">
              <p className="font-semibold">Is this right?</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  onClick={() => {
                    setDescription(detection.description);
                    analyze(detection.description);
                  }}
                  icon={<CheckIcon />}
                  className="flex-1"
                >
                  Yes, analyze it
                </Button>
                <Button variant="secondary" onClick={() => openQuestions()} className="flex-1">
                  No, it&apos;s something else
                </Button>
              </div>
            </div>
          </Card>
        )}

        {step === "questions" && (
          <Questionnaire
            key={questionStart}
            initial={answers}
            initialStep={questionStart}
            intro={
              detection?.isFood ? (
                <div className="flex items-center gap-4 rounded-2xl bg-surface-2 p-3 text-small">
                  {preview && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={preview}
                      alt=""
                      className="size-14 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <p className="leading-relaxed">
                    Sorry we got that wrong. Answer a few questions so we can describe your meal
                    correctly. After review, your answers also help the app recognize this dish next
                    time.
                  </p>
                </div>
              ) : undefined
            }
            onCancel={reset}
            onDone={(a) => {
              setAnswers(a);
              setDescription(buildDescription(a));
              setStep("review");
            }}
          />
        )}

        {step === "review" && !analyzing && (
          <Card className="animate-rise space-y-5">
            <div>
              <h2 className="text-h2">Here&apos;s what we understood</h2>
              <p className="mt-1 text-small text-muted">Tap any answer to change it.</p>
            </div>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {QUESTIONS.map((q, i) => {
                const value = answerText(q, answers[q.id]);
                if (!value) return null;
                return (
                  <li key={q.id}>
                    <button
                      type="button"
                      onClick={() => openQuestions(i)}
                      className="group flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-2"
                    >
                      <span className="w-32 shrink-0 text-small text-muted sm:w-40">{q.label}</span>
                      <span className="flex-1 text-small font-medium first-letter:uppercase">
                        {value}
                      </span>
                      <PencilIcon className="size-4 text-muted opacity-0 transition group-hover:opacity-100 max-sm:opacity-60" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <Button onClick={analyzeFromAnswers} icon={<SparkleIcon />} className="w-full">
              Analyze my meal
            </Button>
          </Card>
        )}

        {step !== "start" && error && (
          <ErrorBanner message={error} onClose={() => setError(null)} />
        )}

        {step === "result" && analysis && (
          <>
            {correctionNote && (
              <p
                role="status"
                className={`animate-rise rounded-2xl p-4 text-small leading-relaxed ${
                  correctionNote === "saved" ? "bg-good-soft" : "bg-warn-soft"
                }`}
              >
                {
                  {
                    saved:
                      "Thanks. Your corrected names were sent for review, so the app can learn these foods.",
                    "partly-saved":
                      "We used your names for this meal. Some were sent for review, but the rest couldn't be sent right now.",
                    "not-saved":
                      "We used your names for this meal, but couldn't send them for review right now.",
                  }[correctionNote]
                }
              </p>
            )}
            <ResultCard
              key={JSON.stringify(analysis.foods.map((f) => f.name))}
              analysis={analysis}
              photo={preview}
              busy={!!busy}
              onCorrect={(fixes) => analyze(description, fixes)}
            />
            <Button
              variant="secondary"
              onClick={reset}
              disabled={!!busy}
              icon={<CameraIcon />}
              className="w-full"
            >
              Analyze another meal
            </Button>
          </>
        )}

        {step !== "result" && <Disclaimer className="mx-auto max-w-lg justify-center pt-4" />}
      </main>
    </>
  );
}
