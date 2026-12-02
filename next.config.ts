import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
