import type { Metadata } from "next";
import { STEP_TITLES } from "@/lib/flow";

export const metadata: Metadata = { title: STEP_TITLES.confirm };

/** Confirm the photo check. The flow itself is rendered by the (flow) layout. */
export default function ConfirmPage() {
  return null;
}
