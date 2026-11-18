"use client";

import { useState } from "react";
import type { Analysis, NameFix } from "@/lib/schema";
import { Disclaimer } from "./Disclaimer";
import {
  CheckIcon,
  FlameIcon,
  HeartIcon,
  LinkIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  RefreshIcon,
  SearchFoodIcon,
  Spinner,
  XIcon,
} from "./icons";
import { Card, btn } from "./ui";

const kcal = (r: { low: number; high: number }) =>
  Math.round(r.low) === Math.round(r.high)
    ? `${Math.round(r.low)}`
    : `${Math.round(r.low)}–${Math.round(r.high)}`;

const confidenceStyle = {
  high: "bg-good-soft text-good",
  medium: "bg-warn-soft text-warn",
  low: "bg-bad-soft text-bad",
};

const verdict = {
  good: { label: "Good combination", style: "bg-good-soft text-good" },
  mixed: { label: "Mixed combination", style: "bg-warn-soft text-warn" },
  poor: { label: "Poor combination", style: "bg-bad-soft text-bad" },
};

function scoreTone(score: number) {
  if (score >= 7) return { color: "var(--good)", label: "Healthy" };
  if (score >= 4) return { color: "var(--warn)", label: "Moderate" };
  return { color: "var(--bad)", label: "Less healthy" };
}

function ScoreRing({ score }: { score: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const tone = scoreTone(score);
  return (
    <div className="relative size-24 shrink-0" role="img" aria-label={`Health score ${score} out of 10`}>
      <svg viewBox="0 0 80 80" className="size-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="8" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke={tone.color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 10)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <p className="text-2xl font-bold leading-none tabular-nums">
          {score}
          <span className="text-sm font-medium text-muted">/10</span>
        </p>
      </div>
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="mb-4 flex items-center gap-2 text-lg font-bold tracking-tight">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">{icon}</span>
      {children}
    </h3>
  );
}

export function ResultCard({
  analysis,
  photo,
  busy,
  onCorrect,
}: {
  analysis: Analysis;
  photo?: string | null;
  busy: boolean;
  onCorrect: (fixes: NameFix[]) => void;
}) {
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState<Record<number, boolean>>({});

  if (analysis.notFood) {
    return (
      <Card className="animate-rise text-center">
        <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-surface-2 text-muted">
          <SearchFoodIcon className="size-6" />
        </span>
        <p className="text-lg font-semibold">No food found</p>
        <p className="mt-1 text-sm text-muted">Try another photo or describe what you ate.</p>
      </Card>
    );
  }

  const fixes: NameFix[] = analysis.foods.flatMap((f, i) => {
    const v = edits[i]?.trim();
    return v && v.toLowerCase() !== f.name.toLowerCase()
      ? [{ original: f.name, corrected: v }]
      : [];
  });
  const score = Math.max(1, Math.min(10, Math.round(analysis.health.score)));
  const tone = scoreTone(score);

  return (
    <div className="animate-rise space-y-4">
      {/* Summary */}
      <Card className="overflow-hidden p-0 sm:p-0">
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="Your meal" className="h-48 w-full object-cover sm:h-56" />
        )}
        <div className="space-y-5 p-5 sm:p-7">
          <div>
            <p className="text-sm font-medium text-muted">Your meal</p>
            <h2 className="text-2xl font-bold tracking-tight">
              {analysis.foods.map((f, i) => edits[i]?.trim() || f.name).join(", ")}
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-between rounded-2xl bg-surface-2 p-4">
              <p className="flex items-center gap-1.5 text-sm font-medium text-muted">
                <FlameIcon className="size-4 text-warn" />
                Calories
              </p>
              <p className="mt-2">
                <span className="text-2xl font-bold tabular-nums sm:text-3xl">{kcal(analysis.totalKcal)}</span>{" "}
                <span className="text-sm font-medium text-muted">kcal</span>
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-4">
              <ScoreRing score={score} />
              <div className="hidden min-w-0 sm:block">
                <p className="text-sm font-medium text-muted">Health score</p>
                <p className="font-semibold" style={{ color: tone.color }}>
                  {tone.label}
                </p>
              </div>
            </div>
          </div>
          <p className="leading-relaxed">{analysis.health.verdict}</p>
        </div>
      </Card>

      {/* Foods */}
      <Card>
        <SectionTitle icon={<FlameIcon className="size-4" />}>What&apos;s in it</SectionTitle>
        <ul className="space-y-3">
          {analysis.foods.map((food, i) => {
            const total = food.ingredients.reduce((s, x) => s + x.kcal, 0) || 1;
            return (
              <li key={i} className="rounded-2xl border border-line p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    {editing[i] ? (
                      <input
                        autoFocus
                        className="w-full rounded-lg border border-brand bg-surface px-3 py-1.5 font-semibold focus:outline-none focus:ring-4 focus:ring-brand/15"
                        value={edits[i] ?? food.name}
                        onChange={(e) => setEdits({ ...edits, [i]: e.target.value })}
                        onKeyDown={(e) => e.key === "Enter" && setEditing({ ...editing, [i]: false })}
                        aria-label={`Correct name for ${food.name}`}
                      />
                    ) : (
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-lg font-semibold">{edits[i]?.trim() || food.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${confidenceStyle[food.confidence]}`}
                        >
                          {food.confidence} confidence
                        </span>
                      </p>
                    )}
                    <p className="mt-1 text-sm text-muted">
                      {food.portion.description} · about {Math.round(food.portion.grams)} g ·{" "}
                      <span className="font-medium text-ink">{kcal(food.kcal)} kcal</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-info hover:bg-info-soft"
                    onClick={() => setEditing({ ...editing, [i]: !editing[i] })}
                  >
                    {editing[i] ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
                    {editing[i] ? "Done" : "Wrong name?"}
                  </button>
                </div>

                <ul className="mt-4 space-y-2.5">
                  {food.ingredients.map((ing, j) => (
                    <li key={j} className="text-sm">
                      <div className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 truncate">{ing.name}</span>
                        <span className="w-14 text-right tabular-nums text-muted">{Math.round(ing.grams)} g</span>
                        <span className="w-16 text-right font-medium tabular-nums">{Math.round(ing.kcal)} kcal</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full bg-brand/60"
                          style={{ width: `${Math.max(2, (ing.kcal / total) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>

        {fixes.length > 0 && (
          <div className="mt-4 flex animate-rise flex-col gap-3 rounded-2xl bg-info-soft p-4 text-sm sm:flex-row sm:items-center">
            <p className="flex-1 leading-relaxed">
              Your corrections will be saved so the app recognizes these foods for everyone next time.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => onCorrect(fixes)}
              className={`${btn.base} bg-info py-2.5 text-white hover:brightness-110`}
            >
              {busy ? <Spinner className="size-4" /> : <RefreshIcon className="size-4" />}
              {busy ? "Re-analyzing…" : "Save and re-analyze"}
            </button>
          </div>
        )}
      </Card>

      {/* Health */}
      <Card>
        <SectionTitle icon={<HeartIcon className="size-4" />}>Health</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-good-soft/60 p-4">
            <p className="mb-2 text-sm font-semibold text-good">The good</p>
            <ul className="space-y-2 text-sm">
              {analysis.health.pros.map((p, i) => (
                <li key={i} className="flex gap-2">
                  <PlusIcon className="mt-0.5 size-4 text-good" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-bad-soft/60 p-4">
            <p className="mb-2 text-sm font-semibold text-bad">Watch out for</p>
            <ul className="space-y-2 text-sm">
              {analysis.health.cons.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <MinusIcon className="mt-0.5 size-4 text-bad" />
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {/* Compatibility */}
      <Card>
        <SectionTitle icon={<LinkIcon className="size-4" />}>Do the ingredients go well together?</SectionTitle>
        <span
          className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${verdict[analysis.compatibility.verdict].style}`}
        >
          {verdict[analysis.compatibility.verdict].label}
        </span>
        <ul className="mt-4 space-y-2 text-sm leading-relaxed">
          {analysis.compatibility.notes.map((n, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-line-strong" />
              {n}
            </li>
          ))}
        </ul>
      </Card>

      {/* Pairings */}
      <Card>
        <SectionTitle icon={<PlusIcon className="size-4" />}>Pairings</SectionTitle>
        <div className="grid gap-5 sm:grid-cols-2">
          <PairingList
            title="Goes well with"
            tone="good"
            items={analysis.pairings.compatible}
          />
          <PairingList
            title="Better not combined with"
            tone="bad"
            items={analysis.pairings.incompatible}
          />
        </div>
      </Card>

      <Disclaimer className="px-1" />
    </div>
  );
}

function PairingList({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "good" | "bad";
  items: { item: string; reason: string }[];
}) {
  const Icon = tone === "good" ? CheckIcon : XIcon;
  return (
    <div>
      <p className={`mb-3 text-sm font-semibold ${tone === "good" ? "text-good" : "text-bad"}`}>{title}</p>
      <ul className="space-y-3 text-sm">
        {items.map((p, i) => (
          <li key={i} className="flex gap-3">
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full ${
                tone === "good" ? "bg-good-soft text-good" : "bg-bad-soft text-bad"
              }`}
            >
              <Icon className="size-3.5" />
            </span>
            <span className="leading-relaxed">
              <span className="font-semibold">{p.item}</span>
              <span className="text-muted"> — {p.reason}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
