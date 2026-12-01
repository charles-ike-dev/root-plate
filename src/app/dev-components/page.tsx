import { notFound } from "next/navigation";
import { ComponentsDemo } from "./ComponentsDemo";

/**
 * A page of the shared overlay and form components, for the browser tests only.
 * It exists when E2E_DEV_PAGES=1 at build time (set by playwright.config.ts);
 * in any other build it is a 404.
 */
export default function DevComponents() {
  if (process.env.E2E_DEV_PAGES !== "1") notFound();
  return <ComponentsDemo />;
}
