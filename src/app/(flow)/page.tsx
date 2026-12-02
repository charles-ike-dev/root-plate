import { preload } from "react-dom";

// Icons on the start screen, fetched early so their buttons don't paint without them.
// crossOrigin matches the CORS-mode request a CSS mask makes, so the preload is reused.
const START_ICONS = ["camera", "upload", "list", "arrow-right", "check", "sparkle", "info"];

/** The start page: add a photo or answer the questions. The flow itself is rendered by
 * the (flow) layout; this page preloads the start screen's icons. */
export default function StartPage() {
  for (const name of START_ICONS) {
    preload(`/icons/${name}.svg`, { as: "image", type: "image/svg+xml", crossOrigin: "anonymous" });
  }
  return null;
}
