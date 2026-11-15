import type { Metadata, Viewport } from "next";
import { EB_Garamond, Figtree, Geist_Mono } from "next/font/google";
import "./globals.css";
import { UploadProvider } from "./upload-manager";

const serif = EB_Garamond({ variable: "--font-serif", subsets: ["latin"], style: ["normal", "italic"] });
const sans = Figtree({ variable: "--font-sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Docketr",
  description: "Your important papers, read and remembered.",
  appleWebApp: { capable: true, title: "Docketr", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#FBFAF0",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
        {/* Uploads live here so they keep going (and show progress) on every tab. */}
        <UploadProvider>{children}</UploadProvider>
      </body>
    </html>
  );
}
