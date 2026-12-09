import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";

// An admin page: never in search results (ROO-118).
export const metadata: Metadata = { title: "Corrections", robots: NOINDEX };

/** Gives the (client) Corrections page its tab title. */
export default function CorrectionsLayout({ children }: LayoutProps<"/admin/corrections">) {
  return children;
}
