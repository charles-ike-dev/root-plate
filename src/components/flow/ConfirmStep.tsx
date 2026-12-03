import type { Detection } from "@/lib/schema";
import { Button } from "@/components/Button";
import { Card } from "@/components/ui";
import { CheckIcon } from "@/components/icons";

/** "We think this is …": the photo check, to accept or correct with the questions. */
export function ConfirmStep({
  detection,
  preview,
  onYes,
  onNo,
}: {
  detection: Detection;
  preview: string | null;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <Card className="animate-rise space-y-6">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="Your meal" className="max-h-80 w-full rounded-2xl object-cover" />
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
        <div data-main-action className="flex flex-col gap-3 sm:flex-row">
          <Button onClick={onYes} icon={<CheckIcon />} className="flex-1">
            Yes, analyze it
          </Button>
          <Button variant="secondary" onClick={onNo} className="flex-1">
            No, it&apos;s something else
          </Button>
        </div>
      </div>
    </Card>
  );
}
