import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { preload } from "react-dom";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Rootplate · Good health starts on your plate",
    template: "%s · Rootplate",
  },
  applicationName: "Rootplate",
  description:
    "Good health starts on your plate. Snap a photo of a meal and get its ingredients, calories, nutrients, health score and pairings.",
};

export const viewport: Viewport = {
  // Browser chrome colour. It can't read CSS variables, so these copy --bg (Light and Dark)
  // from globals.css; keep them in step.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5ef" },
    { media: "(prefers-color-scheme: dark)", color: "#111714" },
  ],
};

// Icons on the start screen, fetched early so their buttons don't paint without them.
const FIRST_SCREEN_ICONS = ["camera", "upload", "list", "arrow-right", "check", "sparkle", "info"];

export default function RootLayout({ children }: LayoutProps<"/">) {
  for (const name of FIRST_SCREEN_ICONS) {
    preload(`/icons/${name}.svg`, { as: "image", type: "image/svg+xml" });
  }
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
