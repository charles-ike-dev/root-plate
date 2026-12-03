import type { Analysis, Nutrients } from "@/lib/schema";
import { kcalText } from "@/lib/portions";
import { Button } from "@/components/Button";
import { Card } from "@/components/ui";
import { FlameIcon } from "@/components/icons";
import { NutrientSummary } from "./NutrientSummary";
import { ScoreRing, scoreTone } from "./ScoreRing";

/** The top of the results: photo, meal name, calories, health score and nutrients. */
export function Summary({
  analysis,
  names,
  photo,
  total,
  nutrients,
  resized,
  onResetPortions,
}: {
  analysis: Analysis;
  /** Food names, with the person's corrections. */
  names: string[];
  photo?: string | null;
  total: { low: number; high: number };
  nutrients: Nutrients | null;
  /** A portion was changed, so the numbers differ from the original estimate. */
  resized: boolean;
  onResetPortions: () => void;
}) {
  const score = Math.max(1, Math.min(10, Math.round(analysis.health.score)));
  const tone = scoreTone(score);
  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="Your meal" className="h-48 w-full object-cover sm:h-56" />
      )}
      <div className="space-y-5 p-5 sm:p-7">
        <div>
          <p className="text-small font-medium text-muted">Your meal</p>
          <h2 className="text-h2">{names.join(", ")}</h2>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col justify-between rounded-2xl bg-surface-2 p-4">
            <p className="flex items-center gap-1.5 text-small font-medium text-muted">
              <FlameIcon className="size-4 text-warn" />
              Calories
            </p>
            <p className="mt-2">
              <span className="text-h2 tabular-nums sm:text-num">{kcalText(total)}</span>{" "}
              <span className="text-small font-medium text-muted">kcal</span>
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-4">
            <ScoreRing score={score} />
            {/* Hidden from screen readers: the ring's own label already says it. */}
            <div aria-hidden="true" className="hidden min-w-0 sm:block">
              <p className="text-small font-medium text-muted">Health score</p>
              <p className="font-semibold" style={{ color: tone.color }}>
                {tone.label}
              </p>
            </div>
          </div>
        </div>
        <p className="leading-relaxed">{analysis.health.verdict}</p>
        {nutrients && <NutrientSummary n={nutrients} />}
        {resized && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-surface-2 px-3 py-2 text-caption text-muted">
            <span className="flex-1">
              Calories and nutrients are adjusted for your portions. The health score is for the
              original estimate.
            </span>
            <Button variant="ghost" size="small" onClick={onResetPortions}>
              Reset portions
            </Button>
          </p>
        )}
      </div>
    </Card>
  );
}
