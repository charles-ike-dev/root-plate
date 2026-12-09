import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ToastProvider } from "@/components/Toast";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { CookieNotice } from "@/components/shell/CookieNotice";
import { siteUrl } from "@/lib/seo";
import { COOKIE_NOTICE_SCRIPT, SITE_TITLE, TITLE_SUFFIX } from "@/lib/site";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

const DESCRIPTION =
  "Good health starts from your plate. Snap a photo of a meal and get its ingredients, calories, nutrients, health score and pairings.";

export const metadata: Metadata = {
  // Absolute URLs (the shared image, canonical links) are built on the site's address.
  metadataBase: siteUrl(),
  title: {
    default: SITE_TITLE,
    template: `%s${TITLE_SUFFIX}`,
  },
  applicationName: "Rootplate",
  description: DESCRIPTION,
  // How a shared link looks (ROO-118): the image is app/opengraph-image.tsx, which X uses too.
  // No title or url here: every page inherits this block, and a fixed one would label
  // every shared page as the home page. Without them, sites read the page's own <title>
  // and address; a page that is shared on purpose (results, /s/) sets its own.
  openGraph: { type: "website", siteName: "Rootplate", locale: "en_GB", description: DESCRIPTION },
  twitter: { card: "summary_large_image", description: DESCRIPTION },
};

export const viewport: Viewport = {
  // Browser chrome colour. It can't read CSS variables, so these copy --bg (Light and Dark)
  // from globals.css; keep them in step.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f5ef" },
    { media: "(prefers-color-scheme: dark)", color: "#111714" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the cookie notice script marks <html> before React loads.
    <html
      lang="en-GB"
      className={`${jakarta.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: COOKIE_NOTICE_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <ToastProvider>
          {/* First visit only, above everything: the cookie notice. */}
          <CookieNotice />
          {children}
          {/* On every page: the desktop footer with the health disclaimer. */}
          <SiteFooter />
        </ToastProvider>
      </body>
    </html>
  );
}
