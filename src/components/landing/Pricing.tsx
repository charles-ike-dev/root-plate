import { Button } from "@/components/Button";
import { CheckIcon, Icon } from "@/components/icons";
import { LandingBlock } from "@/components/landing/LandingBlock";
import { START_HREF } from "@/components/landing/sections";
import { CREDIT_RULES } from "@/lib/billing";
import { BUYING_READY, packsNote, planCards, pricingIntro, type PlanCard } from "@/lib/plans";
import { SIGN_UP_READY } from "@/lib/site";

/**
 * Each plan's button. Free creates an account, or until sign-up exists (ROO-66) starts
 * the guest analysis; Plus goes to Create account and then checkout (the sign-up page
 * reads the plan) once both exist, and until then says it's coming.
 */
function PlanButton({ plan }: { plan: PlanCard }) {
  if (plan.id === "free") {
    // No accounts and no free try: nothing to start yet, so a plain status.
    if (!SIGN_UP_READY && CREDIT_RULES.guestFreeAnalyses < 1) {
      return (
        <p className="w-full rounded-xl bg-surface-2 px-5 py-3.5 text-center text-label text-muted">
          Free accounts are coming
        </p>
      );
    }
    return SIGN_UP_READY ? (
      <Button href="/sign-up" variant="secondary" className="w-full">
        Create a free account
      </Button>
    ) : (
      <Button href={START_HREF} variant="secondary" className="w-full">
        Try it free
      </Button>
    );
  }
  if (BUYING_READY) {
    return (
      <Button href="/sign-up?plan=plus" className="w-full">
        Get Plus
      </Button>
    );
  }
  // Not a disabled button (Tab would skip it, and its reason with it): a plain status,
  // naming what's missing (accounts, or with accounts only checkout).
  return (
    <p className="w-full rounded-xl bg-surface-2 px-5 py-3.5 text-center text-label text-muted">
      {SIGN_UP_READY ? "Plus is coming soon" : "Plus is coming with accounts"}
    </p>
  );
}

/**
 * "Pricing" (Figma Pricing, ROO-116 · 56.3): the Free and Plus cards side by side on
 * desktop and stacked on phones, from lib/plans.ts (billing.ts's prices, in US dollars).
 */
export function Pricing() {
  const note = packsNote();
  return (
    <LandingBlock
      id="pricing"
      className="py-12 lg:py-22"
      innerClassName="flex flex-col items-center gap-7 lg:gap-12"
    >
      <div className="flex max-w-180 flex-col gap-2 text-center">
        <h2 id="pricing-title" className="text-h2 text-ink lg:text-h1">
          Simple pricing
        </h2>
        <p className="text-body text-muted">{pricingIntro()}</p>
      </div>
      {/* role="list": Safari drops a list's semantics when its markers are hidden. */}
      <ul
        role="list"
        className="flex w-full max-w-220 flex-col gap-3 lg:flex-row lg:items-start lg:gap-6"
      >
        {planCards().map((plan) => (
          <li
            key={plan.id}
            aria-labelledby={`landing-plan-${plan.id}`}
            className={`flex flex-1 flex-col items-start gap-4 rounded-3xl bg-surface shadow-card ${
              // The featured card's 2px border takes a pixel of its padding, so both line up.
              plan.featured
                ? "border-2 border-brand p-[calc(1.5rem-1px)]"
                : "border border-line p-6"
            }`}
          >
            <div className="flex w-full items-center gap-2">
              <h3 id={`landing-plan-${plan.id}`} className="flex-1 text-h3 text-ink">
                {plan.name}
              </h3>
              {plan.badge && (
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-small-b text-brand-strong">
                  {plan.badge}
                </span>
              )}
            </div>
            <p className="flex items-baseline gap-1.5">
              <span className="text-h1 text-ink">{plan.price}</span>{" "}
              <span className="text-small text-muted">{plan.per}</span>
            </p>
            <p className="flex w-full items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-small-b text-ink">
              <Icon name="sparkle" className="size-4 shrink-0 text-brand-strong" />
              {plan.credits}
            </p>
            <ul role="list" className="flex w-full flex-col gap-2">
              {plan.benefits.map((line) => (
                <li key={line} className="flex items-start gap-2 text-small text-ink">
                  {/* A list marker drawn as Figma does (a plain tick), not a status report. */}
                  <CheckIcon className="mt-0.5 size-4 shrink-0 text-good" />
                  {line}
                </li>
              ))}
            </ul>
            <PlanButton plan={plan} />
          </li>
        ))}
      </ul>
      {note && <p className="text-center text-small text-muted">{note}</p>}
    </LandingBlock>
  );
}
