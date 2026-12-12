import type { MetadataRoute } from "next";

/*
 * PWA manifest. Next.js serves this at /manifest.webmanifest.
 * iOS requires "Add to Home Screen" for Web Push delivery — this manifest
 * plus the apple-specific meta tags in layout.tsx enable that path.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Disciplina",
    short_name: "Disciplina",
    description:
      "A contemplative practice journal — identities, habits, and a coach that has read everything you've written.",
    start_url: "/",
    display: "standalone",
    background_color: "#0d0c0a",
    theme_color: "#0d0c0a",
    icons: [
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
