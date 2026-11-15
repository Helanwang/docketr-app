"use client";

// The left sidebar menu. Add a new page to the menu by adding a line to TABS.
import Link from "next/link";
import { usePathname } from "next/navigation";

const icons = {
  documents: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /></>,
  files: <path d="M3 6h6l2 2h10v11H3z" />,
  ask: <path d="M4 5h16v11H9l-5 4z" />,
  reminders: <><path d="M6 17v-6a6 6 0 0112 0v6l2 2H4z" /><path d="M10 21h4" /></>,
  history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  plan: <><rect x="3" y="6" width="18" height="12" /><path d="M3 10h18" /><path d="M7 15h4" /></>,
  shared: <><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" /></>,
};

const TABS = [
  { href: "/", label: "Documents", icon: icons.documents, match: (p: string) => p === "/" || p.startsWith("/documents") },
  { href: "/files", label: "Files", icon: icons.files, match: (p: string) => p.startsWith("/files") },
  { href: "/ask", label: "Ask", icon: icons.ask, match: (p: string) => p.startsWith("/ask") },
  { href: "/reminders", label: "Reminders", icon: icons.reminders, match: (p: string) => p.startsWith("/reminders") },
  { href: "/history", label: "History", icon: icons.history, match: (p: string) => p.startsWith("/history") },
  { href: "/shared", label: "Shared", icon: icons.shared, match: (p: string) => p.startsWith("/shared") },
  { href: "/plan", label: "Plan", icon: icons.plan, match: (p: string) => p.startsWith("/plan") },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav className="sidenav" aria-label="Main">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} className={t.match(pathname) ? "on" : ""}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
            {t.icon}
          </svg>
          <span>{t.label}</span>
        </Link>
      ))}
    </nav>
  );
}
