import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { API_HEADERS, securityHeaders } from "./src/lib/security-headers";

// A function of the phase, so `next dev` gets the development headers even when the
// shell sets NODE_ENV to something else.
export default function config(phase: string): NextConfig {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    cacheComponents: true,
    partialPrefetching: true,
    // Don't advertise the framework.
    poweredByHeader: false,
    // The embedded Postgres used without a database server (src/db/index.ts) loads its
    // WebAssembly and data files from its own folder: never bundled.
    serverExternalPackages: ["@electric-sql/pglite"],
    async headers() {
      return [
        { source: "/:path*", headers: securityHeaders(dev) },
        { source: "/api/:path*", headers: API_HEADERS },
      ];
    },
    async redirects() {
      return [
        // The admin page moved under /admin (ROO-8 · 10).
        { source: "/corrections", destination: "/admin/corrections", permanent: false },
        // The flow's steps live under /analyse; the flow starts on the home page.
        { source: "/analyse", destination: "/", permanent: false },
      ];
    },
    turbopack: {
      rules: {
        "*.css": {
          loaders: ["@tailwindcss/turbopack"],
          as: "*.css",
        },
      },
    },
  };
}
