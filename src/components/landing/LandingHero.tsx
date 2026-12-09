import Image from "next/image";
import { Button, buttonClasses } from "@/components/Button";
import { CameraIcon, CheckIcon, Icon } from "@/components/icons";
import { SectionLink } from "@/components/landing/SectionLink";
import { START_HREF } from "@/components/landing/sections";

const REASSURANCE = ["First analysis free", "No account needed to try", "Works on any phone"];

/**
 * The landing page's hero (Figma Hero, ROO-114 · 56.1): the pill, the headline (the
 * page's only h1), the pitch, "Analyse a meal" into the free guest analysis, "See how it
 * works", three reassurances, and the phone showing a result.
 *
 * The phone is one image exported from Figma at 2x (its frame, 14:3088, with its shadow,
 * 800 by 1328 pixels): 400 by 664 around a 328 by 592 phone, so it sits in a box the phone's size, overhanging
 * by its shadow (36px at the sides, 12 above, 60 below), in percentages, so on a screen
 * narrower than the phone it shrinks with its box. With the box sized by its aspect
 * ratio, nothing moves while it loads. The page clips the shadow's sideways overhang
 * (on phones, and its last few pixels from 1024 to 1279px, where the gutter is 32px).
 */
export function LandingHero() {
  return (
    <section
      aria-labelledby="landing-title"
      className="mx-auto flex w-full max-w-page flex-col items-center gap-9 px-4 pt-8 pb-12 lg:flex-row lg:gap-16 lg:px-8 lg:pt-18 lg:pb-22 xl:px-0"
    >
      <div className="flex w-full flex-col items-start gap-4.5 lg:flex-1 lg:gap-6">
        <p className="flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-small-b text-brand-strong">
          <Icon name="sparkle" className="size-3.5" />
          AI meal analysis from a photo
        </p>
        <h1 id="landing-title" className="text-h1 text-ink lg:text-display">
          Good health starts from your plate.
        </h1>
        <p className="text-body text-muted">
          Snap your meal and Rootplate tells you what’s in it, roughly how many calories it has, and
          how healthy it is. In about a minute.
        </p>
        <div className="flex w-full flex-col gap-3 lg:w-auto lg:flex-row">
          <Button href={START_HREF} icon={<CameraIcon />} className="w-full lg:w-auto">
            Analyse a meal
          </Button>
          {/* buttonClasses: a Button can't take the Link props SectionLink needs. */}
          <SectionLink
            id="how-it-works"
            className={buttonClasses({ variant: "secondary", className: "w-full lg:w-auto" })}
          >
            See how it works
          </SectionLink>
        </div>
        <ul className="flex flex-col gap-1.5 lg:flex-row lg:gap-5">
          {REASSURANCE.map((line) => (
            <li key={line} className="flex items-center gap-1.5 text-small text-muted">
              {/* A list marker drawn as Figma does (a plain tick), not a status report. */}
              <CheckIcon className="size-3.5 text-good" />
              {line}
            </li>
          ))}
        </ul>
      </div>
      <div className="relative aspect-[328/592] w-82 max-w-full shrink-0">
        <Image
          src="/landing/hero-phone.png"
          alt="Rootplate on a phone, showing a meal's result: chicken tagine with couscous, a health score of 7 out of 10 and 570 to 710 calories."
          width={400}
          height={664}
          // The desktop page's largest paint: asked for early, ahead of other images.
          loading="eager"
          fetchPriority="high"
          // Its widest (400px; a little less on the narrowest phones). The nearest widths
          // Next offers are 640 (1x screens) and 828 (2x, served as the 800px file).
          sizes="400px"
          // 36/328, 12/592 and 400/328 of the phone box.
          className="absolute -top-[2.027%] -left-[10.976%] h-auto w-[121.95%] max-w-none"
        />
      </div>
    </section>
  );
}
