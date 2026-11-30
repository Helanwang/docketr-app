"use client";

// The left sidebar menu. Add a new page to the menu by adding a line to TABS.
import Link from "next/link";
import { usePathname } from "next/navigation";

const icons = {
  documents: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /></>,
  ask: <path d="M4 5h16v11H9l-5 4z" />,
  reminders: <><path d="M6 17v-6a6 6 0 0112 0v6l2 2H4z" /><path d="M10 21h4" /></>,
  map: <><circle cx="6" cy="6" r="2.5" /><circle cx="18" cy="8" r="2.5" /><circle cx="9" cy="18" r="2.5" /><path d="M8.2 7l7.4.8M7 8.3l1.4 7.2M16.8 10.2L11 16.6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
};

const TABS = [
  { href: "/", label: "Documents", icon: icons.documents, match: (p: string) => p === "/" || p.startsWith("/documents") || p.startsWith("/files") },
  { href: "/ask", label: "Ask", icon: icons.ask, match: (p: string) => p.startsWith("/ask") || p.startsWith("/history") },
  { href: "/reminders", label: "Reminders", icon: icons.reminders, match: (p: string) => p.startsWith("/reminders") },
  { href: "/map", label: "Map", icon: icons.map, match: (p: string) => p.startsWith("/map") },
  { href: "/settings", label: "Settings", icon: icons.settings, match: (p: string) => p.startsWith("/settings") || p.startsWith("/plan") || p.startsWith("/shared") },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav className="sidenav" aria-label="Main">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={t.match(pathname) ? "on" : ""} title={t.label} aria-label={t.label}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
            {t.icon}
          </svg>
          <span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
