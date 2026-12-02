import type { Food } from "@/lib/schema";
import { Button } from "@/components/Button";
import { CheckIcon, PencilIcon, RefreshIcon } from "@/components/icons";

const confidenceStyle = {
  high: "bg-good-soft text-good",
  medium: "bg-warn-soft text-warn",
  low: "bg-bad-soft text-bad",
};

/** A food's name with its confidence, or a field to correct it while editing. */
export function FoodName({
  food,
  edit,
  editing,
  onChange,
  onDone,
}: {
  food: Food;
  /** The person's name for it, if they typed one. */
  edit: string | undefined;
  editing: boolean;
  onChange: (name: string) => void;
  onDone: () => void;
}) {
  if (editing) {
    return (
      <input
        autoFocus
        className="w-full rounded-lg border border-brand bg-surface px-3 py-1.5 font-semibold focus:outline-none focus:ring-4 focus:ring-brand/15"
        value={edit ?? food.name}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onDone()}
        aria-label={`Correct name for ${food.name}`}
      />
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-2">
      <span className="text-h3">{edit?.trim() || food.name}</span>
      <span
        className={`rounded-full px-2 py-0.5 text-caption font-semibold ${confidenceStyle[food.confidence]}`}
      >
        {food.confidence} confidence
      </span>
    </p>
  );
}

/** "Wrong name?" opens the name field; "Done" closes it. */
export function WrongNameButton({ editing, onToggle }: { editing: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-small font-medium text-info hover:bg-info-soft"
      onClick={onToggle}
    >
      {editing ? <CheckIcon className="size-4" /> : <PencilIcon className="size-4" />}
      {editing ? "Done" : "Wrong name?"}
    </button>
  );
}

/** Shown once a name is changed: re-analyze with the new names and send them for review. */
export function SaveNamesBar({ busy, onSave }: { busy: boolean; onSave: () => void }) {
  return (
    <div className="mt-4 flex animate-rise flex-col gap-3 rounded-2xl bg-info-soft p-4 text-small sm:flex-row sm:items-center">
      <p className="flex-1 leading-relaxed">
        We&apos;ll use your names for this meal right away, and send them for review so the app can
        learn these foods.
      </p>
      <Button
        size="small"
        loading={busy}
        loadingLabel="Re-analyzing…"
        onClick={onSave}
        icon={<RefreshIcon />}
      >
        Save and re-analyze
      </Button>
    </div>
  );
}
