import Link from "next/link";
// One extracted detail (label, value, and the exact source line). Shared by pages.
import type { DocumentDetails } from "@/lib/extract";
import { Nav } from "./nav";
import { SidebarUploads } from "./upload-manager";

export type DetailItem = DocumentDetails["details"][number];

const KIND_LABEL: Record<DetailItem["kind"], string> = {
  deadline: "DEADLINE",
  date: "DATE",
  amount: "AMOUNT",
  name: "NAME",
  other: "NOTE",
};

export function Detail({ d }: { d: DetailItem }) {
  return (
    <div className="detail">
      <div className="detail-row">
        <span className={`kind kind-${d.kind}`}>{KIND_LABEL[d.kind]}</span>
        <span className="detail-label">{d.label}</span>
        <span className="detail-value">{d.value}</span>
      </div>
      <div className="source">↳ “{d.source_line}”</div>
    </div>
  );
}

export function PixelD() {
  // 4x4 grid, the Original Pixel D
  const on = [0, 1, 2, 4, 7, 8, 11, 12, 13, 14];
  return (
    <span className="pixel-d" aria-hidden>
      {Array.from({ length: 16 }, (_, i) => (
        <i key={i} className={on.includes(i) ? "on" : ""} />
      ))}
    </span>
  );
}

export function Header({ email }: { email?: string }) {
  // Signed out (or not set up yet): just the logo.
  if (!email) {
    return (
      <header className="top">
        <Link href="/" className="brand">
          <PixelD />
          <span className="wordmark">docketr</span>
        </Link>
      </header>
    );
  }
  // Signed in: the left sidebar. It is fixed to the left edge; the page content sits beside it.
  return (
    <aside className="sidebar">
      <Link href="/" className="brand side-brand">
        <PixelD />
        <span className="wordmark">docketr</span>
      </Link>
      <Nav />
      <SidebarUploads />
      <div className="side-foot">
        <Link href="/privacy" className="link">Privacy</Link>
        <Link href="/terms" className="link">Terms</Link>
        <Link href="/feedback" className="link">Send feedback</Link>
        <Link href="/settings" className="side-email" title={email}>{email}</Link>
        <form action="/auth/signout" method="post">
          <button type="submit" className="link">Sign out</button>
        </form>
      </div>
    </aside>
  );
}
