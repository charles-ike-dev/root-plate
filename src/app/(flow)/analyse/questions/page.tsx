import type { Metadata } from "next";
import { STEP_TITLES } from "@/lib/flow";

// A step of the flow: opened on its own it starts a new meal (or shows the start), so
// search engines are pointed at the start page, where every meal begins (ROO-118).
export const metadata: Metadata = { title: STEP_TITLES.questions, alternates: { canonical: "/" } };

/** The questions about the meal. The flow itself is rendered by the (flow) layout. */
export default function QuestionsPage() {
  return null;
}
