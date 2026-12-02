"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { resumeMeal } from "@/lib/flow-store";
import { ArrowLeftIcon } from "@/components/icons";

/**
 * "Back to analysis": back to the meal in progress at its step (see resumeMeal), or to
 * the start if there is none. A modified click (new tab or window) keeps the plain link.
 */
export function BackToAnalysis() {
  const router = useRouter();
  return (
    <Link
      href="/"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        router.push(resumeMeal());
      }}
      className="inline-flex items-center gap-1.5 text-small font-medium text-muted hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" />
      Back to analysis
    </Link>
  );
}
