import type { NextConfig } from "next";
import { API_HEADERS, securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Don't advertise the framework.
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders() },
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

export default nextConfig;
