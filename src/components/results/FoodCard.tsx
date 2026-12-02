import type { Food } from "@/lib/schema";
import { PORTION_STEPS, kcalText } from "@/lib/portions";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { FoodName, WrongNameButton } from "./NameCorrection";

/** One food: its name (correctable), a portion stepper and its ingredients. */
export function FoodCard({
  food,
  scale,
  onStep,
  edit,
  editing,
  onEdit,
  onToggleEditing,
}: {
  food: Food;
  /** Portion multiplier, 1 for the estimate. */
  scale: number;
  onStep: (dir: 1 | -1) => void;
  edit: string | undefined;
  editing: boolean;
  onEdit: (name: string) => void;
  onToggleEditing: () => void;
}) {
  const total = food.ingredients.reduce((s, x) => s + x.kcal, 0) || 1;
  return (
    <li className="rounded-2xl border border-line p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <FoodName
            food={food}
            edit={edit}
            editing={editing}
            onChange={onEdit}
            onDone={onToggleEditing}
          />
          <p className="mt-1 text-small text-muted">
            Estimated: {food.portion.description} · about {Math.round(food.portion.grams)} g
          </p>
        </div>
        <WrongNameButton editing={editing} onToggle={onToggleEditing} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center rounded-xl border border-line bg-surface-2 p-1">
          <button
            type="button"
            onClick={() => onStep(-1)}
            disabled={scale === PORTION_STEPS[0]}
            aria-label={`Smaller portion of ${food.name}`}
            className="grid size-8 place-items-center rounded-lg text-ink transition hover:bg-surface disabled:opacity-30"
          >
            <MinusIcon className="size-4" />
          </button>
          <span className="min-w-24 px-2 text-center text-small" aria-live="polite">
            <span className="font-semibold tabular-nums">
              {Math.round(food.portion.grams * scale)} g
            </span>
            {scale !== 1 && <span className="text-muted"> · ×{scale}</span>}
          </span>
          <button
            type="button"
            onClick={() => onStep(1)}
            disabled={scale === PORTION_STEPS[PORTION_STEPS.length - 1]}
            aria-label={`Larger portion of ${food.name}`}
            className="grid size-8 place-items-center rounded-lg text-ink transition hover:bg-surface disabled:opacity-30"
          >
            <PlusIcon className="size-4" />
          </button>
        </div>
        <span className="text-small font-semibold tabular-nums">
          {kcalText({ low: food.kcal.low * scale, high: food.kcal.high * scale })} kcal
        </span>
        {scale === 1 && (
          <span className="text-caption text-muted">Ate more or less? Adjust here.</span>
        )}
      </div>

      <ul className="mt-4 space-y-2.5">
        {food.ingredients.map((ing, j) => (
          <li key={j} className="text-small">
            <div className="flex items-baseline gap-3">
              <span className="min-w-0 flex-1 truncate">{ing.name}</span>
              <span className="w-14 text-right tabular-nums text-muted">
                {Math.round(ing.grams * scale)} g
              </span>
              <span className="w-16 text-right font-medium tabular-nums">
                {Math.round(ing.kcal * scale)} kcal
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
}
