import { formatSalt } from "@/lib/nutrition";
import type { Nutrients } from "@/lib/schema";

/** Macros as a bar and three numbers, then fibre, sugar, saturated fat and salt (UK labels). */
export function NutrientSummary({ n }: { n: Nutrients }) {
  // Share of energy from each macro (4 kcal/g protein and carbs, 9 kcal/g fat).
  const macros = [
    { label: "Protein", grams: n.protein, kcal: n.protein * 4, color: "var(--brand)" },
    { label: "Carbs", grams: n.carbs, kcal: n.carbs * 4, color: "var(--info)" },
    { label: "Fat", grams: n.fat, kcal: n.fat * 9, color: "var(--warn)" },
  ];
  const energy = macros.reduce((s, m) => s + m.kcal, 0) || 1;
  const minor = [
    { label: "Fibre", value: `${Math.round(n.fiber)} g` },
    { label: "Sugar", value: `${Math.round(n.sugar)} g` },
    { label: "Saturated fat", value: `${Math.round(n.saturatedFat)} g` },
    { label: "Salt", value: formatSalt(n.sodium) },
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
            <p className="text-h3 tabular-nums">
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
