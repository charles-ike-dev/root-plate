import type { MetadataRoute } from "next";

/** Lets phones add the app to the home screen with the right name and icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rootplate",
    lang: "en-GB",
    dir: "ltr",
    short_name: "Rootplate",
    description:
      "Good health starts from your plate. Analyse meals from a photo or a few questions: ingredients, calories, health score and pairings.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f5ef",
    theme_color: "#12855b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
