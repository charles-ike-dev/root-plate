"use client";

import { useState } from "react";
import type { Analysis, NameFix } from "@/lib/schema";
import { scaledNutrients, scaledTotal, stepPortion } from "@/lib/portions";
import { Disclaimer } from "@/components/Disclaimer";
import { Card } from "@/components/ui";
import { FlameIcon, SearchIcon } from "@/components/icons";
import { FoodCard } from "./FoodCard";
import { CompatibilitySection, HealthSection, PairingsSection, SectionTitle } from "./Insights";
import { SaveNamesBar } from "./NameCorrection";
import { Summary } from "./Summary";

/**
 * The results of an analysis. Name corrections and portion changes stay in this
 * component: portions rescale calories and nutrients here, without a new AI call.
 */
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
    // Every result shows the health disclaimer, this one too.
    return (
      <div className="flex animate-rise flex-col gap-4">
        <Card className="text-center">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-surface-2 text-muted">
            <SearchIcon className="size-6" />
          </span>
          <p className="text-h3">No food found</p>
          <p className="mt-1 text-small text-muted">Try another photo or describe what you ate.</p>
        </Card>
        <Disclaimer className="px-1 lg:hidden" />
      </div>
    );
  }

  const fixes: NameFix[] = analysis.foods.flatMap((f, i) => {
    const v = edits[i]?.trim();
    return v && v.toLowerCase() !== f.name.toLowerCase()
      ? [{ original: f.name, corrected: v }]
      : [];
  });
  const scale = (i: number) => scales[i] ?? 1;

  return (
    // A flex column with gaps: the disclaimer, hidden on desktop, adds no space there.
    <div className="flex animate-rise flex-col gap-4">
      <Summary
        analysis={analysis}
        names={analysis.foods.map((f, i) => edits[i]?.trim() || f.name)}
        photo={photo}
        total={scaledTotal(analysis, scale)}
        nutrients={scaledNutrients(analysis, scale)}
        resized={analysis.foods.some((_, i) => scale(i) !== 1)}
        onResetPortions={() => setScales({})}
      />

      <Card>
        <SectionTitle icon={<FlameIcon className="size-4" />}>What&apos;s in it</SectionTitle>
        <ul className="space-y-3">
          {analysis.foods.map((food, i) => (
            <FoodCard
              key={i}
              food={food}
              scale={scale(i)}
              onStep={(dir) => setScales({ ...scales, [i]: stepPortion(scale(i), dir) })}
              edit={edits[i]}
              editing={!!editing[i]}
              onEdit={(name) => setEdits({ ...edits, [i]: name })}
              onToggleEditing={() => setEditing({ ...editing, [i]: !editing[i] })}
            />
          ))}
        </ul>
        {fixes.length > 0 && <SaveNamesBar busy={busy} onSave={() => onCorrect(fixes)} />}
      </Card>

      <HealthSection health={analysis.health} />
      <CompatibilitySection compatibility={analysis.compatibility} />
      <PairingsSection pairings={analysis.pairings} />

      <Disclaimer className="px-1 lg:hidden" />
    </div>
  );
}
