import type { Metadata } from "next";
import { STEP_TITLES } from "@/lib/flow";

// A step of the flow: opened on its own it shows the start, so search engines are
// pointed at the start page instead (ROO-118).
export const metadata: Metadata = { title: STEP_TITLES.review, alternates: { canonical: "/" } };

/** Review the answers before the analysis. The flow itself is rendered by the (flow) layout. */
export default function ReviewPage() {
  return null;
}
