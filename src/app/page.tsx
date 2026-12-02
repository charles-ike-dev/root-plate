import { preload } from "react-dom";
import { FlowErrorBoundary } from "@/components/flow/FlowErrorBoundary";
import { MealFlow } from "@/components/flow/MealFlow";

// Icons on the start screen, fetched early so their buttons don't paint without them.
// crossOrigin matches the CORS-mode request a CSS mask makes, so the preload is reused.
const START_ICONS = ["camera", "upload", "list", "arrow-right", "check", "sparkle", "info"];

export default function Home() {
  for (const name of START_ICONS) {
    preload(`/icons/${name}.svg`, { as: "image", type: "image/svg+xml", crossOrigin: "anonymous" });
  }
  return (
    <FlowErrorBoundary>
      <MealFlow />
    </FlowErrorBoundary>
  );
}
