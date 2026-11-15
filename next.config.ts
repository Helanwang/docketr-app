import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdf.js runs on the server to pull text out of PDFs; load it as a normal Node package.
  serverExternalPackages: ["pdfjs-dist"],
};

export default nextConfig;
