// Makes Docketr installable: "Add to Home Screen" gives it an icon
// and opens it full-screen like a downloaded app.
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Docketr",
    short_name: "Docketr",
    description: "Your important papers, read and remembered.",
    start_url: "/",
    display: "standalone",
    background_color: "#FBFAF0",
    theme_color: "#FBFAF0",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
