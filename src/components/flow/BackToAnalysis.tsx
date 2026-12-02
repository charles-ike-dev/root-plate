"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { STEP_PATHS } from "@/lib/flow";
import { cameFromFlow, resumeStep } from "@/lib/flow-store";
import { ArrowLeftIcon } from "@/components/icons";

/**
 * "Back to analysis": back to the meal in progress at the step it was on (history Back
 * when Corrections was opened from the flow), or to the start if there is none. A
 * modified click (new tab or window) keeps the plain link.
 */
export function BackToAnalysis() {
  const router = useRouter();
  return (
    <Link
      href="/"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        // Opened from the flow: going back keeps the meal's own history entries (so
        // the browser's Back still walks its steps) instead of adding one.
        if (cameFromFlow()) {
          e.preventDefault();
          history.back();
          return;
        }
        const step = resumeStep();
        if (step && step !== "start") {
          e.preventDefault();
          router.push(STEP_PATHS[step]);
        }
      }}
      className="inline-flex items-center gap-1.5 text-small font-medium text-muted hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" />
      Back to analysis
    </Link>
  );
}
