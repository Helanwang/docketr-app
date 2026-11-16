// Small footer used on every page, with the privacy link.
import Link from "next/link";

export function Footer() {
  return (
    <footer>
      Only you see your documents. Never sold. Never used to train AI.{" "}
      <Link href="/privacy" className="link">Privacy</Link> · <Link href="/terms" className="link">Terms</Link> ·{" "}
      <Link href="/feedback" className="link">Feedback</Link>
    </footer>
  );
}
