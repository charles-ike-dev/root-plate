import { Button } from "@/components/Button";
import { CameraIcon } from "@/components/icons";
import { START_HREF } from "@/components/landing/sections";
import { freeTryLine } from "@/lib/plans";

/**
 * "Final call to action" (Figma, ROO-117 · 56.4): a green band with the closing line and
 * "Analyse a meal" into the guest analysis. The band is brand-fill, not brand: white text
 * on it passes AA in dark mode too (ROO-11).
 */
export function FinalCta() {
  return (
    <section aria-labelledby="final-cta-title" className="py-12 lg:py-22">
      <div className="mx-auto w-full max-w-page px-4 lg:px-8 xl:px-0">
        <div className="flex flex-col items-center gap-5 rounded-[32px] bg-brand-fill px-6 py-11 text-center text-on-brand lg:px-14 lg:py-18">
          <h2 id="final-cta-title" className="text-h2 lg:text-display">
            Start with your next meal
          </h2>
          <p className="text-body">{freeTryLine()}</p>
          <Button href={START_HREF} variant="secondary" icon={<CameraIcon />}>
            Analyse a meal
          </Button>
        </div>
      </div>
    </section>
  );
}
