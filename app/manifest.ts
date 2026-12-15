import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "WorkOnline — Document Studio & Productivity Suite",
    short_name: "WorkOnline",
    description:
      "Create, edit, convert, and manage PDFs, Word documents, resumes, student calculators, and AI workflows across all devices.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#070405",
    theme_color: "#DC2626",
    categories: ["productivity", "utilities", "education", "business"],
    icons: [
      {
        src: "/brand/logo-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/logo-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/logo-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/logo-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
    shortcuts: [
      {
        name: "Document Studio",
        short_name: "Word Editor",
        description: "Open the full Word-compatible Document Studio",
        url: "/documents/editor",
        icons: [{ src: "/brand/logo-192.png", sizes: "192x192" }],
      },
      {
        name: "PDF Tools",
        short_name: "PDF Suite",
        description: "Merge, split, compress, and convert PDFs",
        url: "/tools?category=pdf",
        icons: [{ src: "/brand/logo-192.png", sizes: "192x192" }],
      },
      {
        name: "PowerPoint Studio",
        short_name: "Slides",
        description: "Create 16:9 slide decks and export offline .pptx files",
        url: "/documents/presentation",
        icons: [{ src: "/brand/logo-192.png", sizes: "192x192" }],
      },
      {
        name: "Student Zone",
        short_name: "Students",
        description: "CGPA, SGPA, attendance, and study planner",
        url: "/student-zone",
        icons: [{ src: "/brand/logo-192.png", sizes: "192x192" }],
      },
    ],
  };
}
