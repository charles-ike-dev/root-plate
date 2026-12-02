import type { Metadata } from "next";
import { STEP_TITLES } from "@/lib/flow";

export const metadata: Metadata = { title: STEP_TITLES.questions };

/** The questions about the meal. The flow itself is rendered by the (flow) layout. */
export default function QuestionsPage() {
  return null;
}
