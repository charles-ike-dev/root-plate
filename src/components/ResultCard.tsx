"use client";

import { useState } from "react";
import type { Analysis, NameFix, Nutrients } from "@/lib/schema";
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
    <div
      className="relative size-24 shrink-0"
      role="img"
      aria-label={`Health score ${score} out of 10`}
    >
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
        <p className="text-h2 font-bold leading-none tabular-nums">
          {score}
          <span className="text-small font-medium text-muted">/10</span>
        </p>
      </div>
    </div>
  );
}

/** Portion multipliers the user can step through. */
const STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];

const NUTRIENT_KEYS = [
  "protein",
  "carbs",
  "fat",
  "saturatedFat",
  "fiber",
  "sugar",
  "sodium",
] as const;

function NutrientSummary({ n }: { n: Nutrients }) {
  // Share of energy from each macro (4 kcal/g protein and carbs, 9 kcal/g fat).
  const macros = [
    { label: "Protein", grams: n.protein, kcal: n.protein * 4, color: "var(--brand)" },
    { label: "Carbs", grams: n.carbs, kcal: n.carbs * 4, color: "var(--info)" },
    { label: "Fat", grams: n.fat, kcal: n.fat * 9, color: "var(--warn)" },
  ];
  const energy = macros.reduce((s, m) => s + m.kcal, 0) || 1;
  const minor = [
    { label: "Fiber", value: `${Math.round(n.fiber)} g` },
    { label: "Sugar", value: `${Math.round(n.sugar)} g` },
    { label: "Saturated fat", value: `${Math.round(n.saturatedFat)} g` },
    { label: "Sodium", value: `${Math.round(n.sodium)} mg` },
  ];
  return (
    <div className="space-y-3">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        {macros.map((m) => (
          <div
            key={m.label}
            style={{ width: `${(m.kcal / energy) * 100}%`, background: m.color }}
          />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {macros.map((m) => (
          <div key={m.label}>
            <p className="flex items-center gap-1.5 text-caption font-medium text-muted">
              <span className="size-2 rounded-full" style={{ background: m.color }} />
              {m.label}
            </p>
            <p className="text-h3 font-bold tabular-nums">
              {Math.round(m.grams)}
              <span className="text-small font-medium text-muted"> g</span>
            </p>
          </div>
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-line pt-3 text-small sm:grid-cols-4">
        {minor.map((m) => (
          <div key={m.label} className="flex justify-between gap-2 sm:block">
            <dt className="text-muted">{m.label}</dt>
            <dd className="font-semibold tabular-nums">{m.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function SectionTitle({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h3 className="mb-4 flex items-center gap-2 text-h3 font-bold tracking-tight">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">
        {icon}
      </span>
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
  const [scales, setScales] = useState<Record<number, number>>({});

  if (analysis.notFood) {
    return (
      <Card className="animate-rise text-center">
        <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-surface-2 text-muted">
          <SearchFoodIcon className="size-6" />
        </span>
        <p className="text-h3 font-semibold">No food found</p>
        <p className="mt-1 text-small text-muted">Try another photo or describe what you ate.</p>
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

  // Portion changes rescale calories and nutrients locally, without a new AI call.
  const scale = (i: number) => scales[i] ?? 1;
  const resized = analysis.foods.some((_, i) => scale(i) !== 1);
  const step = (i: number, dir: 1 | -1) => {
    const at = STEPS.indexOf(scale(i));
    const next = STEPS[Math.max(0, Math.min(STEPS.length - 1, at + dir))];
    setScales({ ...scales, [i]: next });
  };
  const total = {
    low: Math.max(
      0,
      analysis.totalKcal.low +
        analysis.foods.reduce((s, f, i) => s + f.kcal.low * (scale(i) - 1), 0),
    ),
    high: Math.max(
      0,
      analysis.totalKcal.high +
        analysis.foods.reduce((s, f, i) => s + f.kcal.high * (scale(i) - 1), 0),
    ),
  };
  const nutrients = Object.fromEntries(
    NUTRIENT_KEYS.map((k) => [
      k,
      analysis.foods.reduce((s, f, i) => s + (f.nutrients?.[k] ?? 0) * scale(i), 0),
    ]),
  ) as Nutrients;
  const hasNutrients = analysis.foods.every((f) => f.nutrients);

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
            <p className="text-small font-medium text-muted">Your meal</p>
            <h2 className="text-h2 font-bold tracking-tight">
              {analysis.foods.map((f, i) => edits[i]?.trim() || f.name).join(", ")}
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col justify-between rounded-2xl bg-surface-2 p-4">
              <p className="flex items-center gap-1.5 text-small font-medium text-muted">
                <FlameIcon className="size-4 text-warn" />
                Calories
              </p>
              <p className="mt-2">
                <span className="text-h2 font-bold tabular-nums sm:text-h1">{kcal(total)}</span>{" "}
                <span className="text-small font-medium text-muted">kcal</span>
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-4">
              <ScoreRing score={score} />
              <div className="hidden min-w-0 sm:block">
                <p className="text-small font-medium text-muted">Health score</p>
                <p className="font-semibold" style={{ color: tone.color }}>
                  {tone.label}
                </p>
              </div>
            </div>
          </div>
          <p className="leading-relaxed">{analysis.health.verdict}</p>
          {hasNutrients && <NutrientSummary n={nutrients} />}
          {resized && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface-2 px-3 py-2 text-caption text-muted">
              <span className="flex-1">
                Calories and nutrients are adjusted for your portions. The health score is for the
                original estimate.
              </span>
              <button
                type="button"
                onClick={() => setScales({})}
                className="font-semibold text-info hover:underline"
              >
                Reset portions
              </button>
            </p>
          )}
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
                        onKeyDown={(e) =>
                          e.key === "Enter" && setEditing({ ...editing, [i]: false })
                        }
                        aria-label={`Correct name for ${food.name}`}
                      />
                    ) : (
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-h3 font-semibold">
                          {edits[i]?.trim() || food.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-caption font-semibold ${confidenceStyle[food.confidence]}`}
                        >
                          {food.confidence} confidence
                        </span>
                      </p>
                    )}
                    <p className="mt-1 text-small text-muted">
                      Estimated: {food.portion.description} · about {Math.round(food.portion.grams)}{" "}
                      g
                    </p>
                  </div>
                  <button
                    type="button"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-small font-medium text-info hover:bg-info-soft"
                    onClick={() => setEditing({ ...editing, [i]: !editing[i] })}
                  >
                    {editing[i] ? (
                      <CheckIcon className="size-4" />
                    ) : (
                      <PencilIcon className="size-4" />
                    )}
                    {editing[i] ? "Done" : "Wrong name?"}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center rounded-xl border border-line bg-surface-2 p-1">
                    <button
                      type="button"
                      onClick={() => step(i, -1)}
                      disabled={scale(i) === STEPS[0]}
                      aria-label={`Smaller portion of ${food.name}`}
                      className="grid size-8 place-items-center rounded-lg text-ink transition hover:bg-surface disabled:opacity-30"
                    >
                      <MinusIcon className="size-4" />
                    </button>
                    <span className="min-w-24 px-2 text-center text-small" aria-live="polite">
                      <span className="font-semibold tabular-nums">
                        {Math.round(food.portion.grams * scale(i))} g
                      </span>
                      {scale(i) !== 1 && <span className="text-muted"> · ×{scale(i)}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => step(i, 1)}
                      disabled={scale(i) === STEPS[STEPS.length - 1]}
                      aria-label={`Larger portion of ${food.name}`}
                      className="grid size-8 place-items-center rounded-lg text-ink transition hover:bg-surface disabled:opacity-30"
                    >
                      <PlusIcon className="size-4" />
                    </button>
                  </div>
                  <span className="text-small font-semibold tabular-nums">
                    {kcal({ low: food.kcal.low * scale(i), high: food.kcal.high * scale(i) })} kcal
                  </span>
                  {scale(i) === 1 && (
                    <span className="text-caption text-muted">Ate more or less? Adjust here.</span>
                  )}
                </div>

                <ul className="mt-4 space-y-2.5">
                  {food.ingredients.map((ing, j) => (
                    <li key={j} className="text-small">
                      <div className="flex items-baseline gap-3">
                        <span className="min-w-0 flex-1 truncate">{ing.name}</span>
                        <span className="w-14 text-right tabular-nums text-muted">
                          {Math.round(ing.grams * scale(i))} g
                        </span>
                        <span className="w-16 text-right font-medium tabular-nums">
                          {Math.round(ing.kcal * scale(i))} kcal
                        </span>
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
          <div className="mt-4 flex animate-rise flex-col gap-3 rounded-2xl bg-info-soft p-4 text-small sm:flex-row sm:items-center">
            <p className="flex-1 leading-relaxed">
              We&apos;ll use your names for this meal right away, and send them for review so the
              app can learn these foods.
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
            <p className="mb-2 text-small font-semibold text-good">The good</p>
            <ul className="space-y-2 text-small">
              {analysis.health.pros.map((p, i) => (
                <li key={i} className="flex gap-2">
                  <PlusIcon className="mt-0.5 size-4 text-good" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-bad-soft/60 p-4">
            <p className="mb-2 text-small font-semibold text-bad">Watch out for</p>
            <ul className="space-y-2 text-small">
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
        <SectionTitle icon={<LinkIcon className="size-4" />}>
          Do the ingredients go well together?
        </SectionTitle>
        <span
          className={`inline-block rounded-full px-3 py-1 text-small font-semibold ${verdict[analysis.compatibility.verdict].style}`}
        >
          {verdict[analysis.compatibility.verdict].label}
        </span>
        <ul className="mt-4 space-y-2 text-small leading-relaxed">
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
          <PairingList title="Goes well with" tone="good" items={analysis.pairings.compatible} />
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
      <p className={`mb-3 text-small font-semibold ${tone === "good" ? "text-good" : "text-bad"}`}>
        {title}
      </p>
      <ul className="space-y-3 text-small">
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
