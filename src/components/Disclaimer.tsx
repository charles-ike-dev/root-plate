import { InfoIcon } from "./icons";

export function Disclaimer({ className = "", id }: { className?: string; id?: string }) {
  return (
    <p id={id} className={`flex gap-2 text-caption leading-relaxed text-muted ${className}`}>
      <InfoIcon className="mt-px size-4 shrink-0" />
      <span>
        Estimates for general information only. Calories from photos can be off by 20 to 40 percent.
        Not medical or nutritional advice, and not a reliable allergen check. Consult a doctor or
        registered dietitian for personal guidance.
      </span>
    </p>
  );
}
