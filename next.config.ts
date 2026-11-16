import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A separate build folder for production checks, so they never disturb the running dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // pdf.js runs on the server to pull text out of PDFs; load it as a normal Node package.
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
