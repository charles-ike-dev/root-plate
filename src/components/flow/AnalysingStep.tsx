import { Card } from "@/components/ui";
import { Spinner } from "@/components/icons";

/** The full-screen wait while a meal is analyzed (a re-analysis keeps the result visible). */
export function AnalysingStep({ label, preview }: { label: string; preview: string | null }) {
  return (
    <Card className="animate-rise space-y-5 text-center">
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview} alt="" className="mx-auto h-40 w-40 rounded-2xl object-cover" />
      )}
      <div className="flex flex-col items-center gap-3">
        <Spinner className="size-8 text-brand" />
        <p className="text-h3">{label}</p>
        <p className="max-w-sm text-balance text-small text-muted">
          Breaking it into ingredients and estimating portions. This usually takes 10 to 30 seconds.
        </p>
      </div>
    </Card>
  );
}
