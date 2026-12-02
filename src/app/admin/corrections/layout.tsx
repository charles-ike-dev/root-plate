import type { Metadata } from "next";

export const metadata: Metadata = { title: "Corrections" };

/** Gives the (client) Corrections page its tab title. */
export default function CorrectionsLayout({ children }: LayoutProps<"/admin/corrections">) {
  return children;
}
