import type { Metadata } from "next";
import { STEP_TITLES } from "@/lib/flow";

export const metadata: Metadata = { title: STEP_TITLES.result };

/** The results of the analysis. The flow itself is rendered by the (flow) layout. */
export default function ResultPage() {
  return null;
}
