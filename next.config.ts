import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A separate build folder for production checks, so they never disturb the running dev server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // pdf.js runs on the server to pull text out of PDFs; load it as a normal Node package.
  serverExternalPackages: ["pdfjs-dist"],
  // On Vercel, pdf.js loads its worker file at run time, and the file tracer doesn't see that, so the file was
  // missing in production ("Cannot find module .../pdf.worker.mjs"). Every text PDF then fell back to Claude
  // retyping the whole document: over a minute and several times the cost. Ship the worker with the upload routes
  // (found 2026-11-27 with the upload timing logs and Vercel's runtime logs).
  outputFileTracingIncludes: {
    "/api/**/*": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
  },
};

export default nextConfig;
