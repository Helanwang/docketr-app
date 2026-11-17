// Small footer with the privacy link. Not shown on the app's tabs any more (Helan, 2026-11-17):
// Privacy, Terms, Send feedback and Sign out are in Settings.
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
