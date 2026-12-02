import { preload } from "react-dom";
import { FlowErrorBoundary } from "@/components/flow/FlowErrorBoundary";
import { MealFlow } from "@/components/flow/MealFlow";

// Icons on the start screen, fetched early so their buttons don't paint without them.
// crossOrigin matches the CORS-mode request a CSS mask makes, so the preload is reused.
const START_ICONS = ["camera", "upload", "list", "arrow-right", "check", "sparkle", "info"];

/**
 * The analysis flow: the start page (/) and its steps (/analyse/...). The flow is
 * rendered here, so moving between steps changes the URL without loading a page (see
 * lib/flow-store.ts); each step's page only gives its URL and its title for a first
 * load (MealFlow keeps the title up to date after that).
 */
export default function FlowLayout({ children }: LayoutProps<"/">) {
  for (const name of START_ICONS) {
    preload(`/icons/${name}.svg`, { as: "image", type: "image/svg+xml", crossOrigin: "anonymous" });
  }
  return (
    <>
      <FlowErrorBoundary>
        <MealFlow />
      </FlowErrorBoundary>
      {children}
    </>
  );
}
