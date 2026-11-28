import Link from "next/link";
import { FREE_CREDITS, PLUS_CREDITS_PER_MONTH, PLUS_PRICE } from "@/lib/plan";

// Shown instead of the upload box when someone can't upload. For free-trial accounts that means the free
// credits are used up, which is the moment the upgrade is shown (Helan, 2026-11-27).
export function PlanRequired({ hasDocs, usedFree = false }: { hasDocs: boolean; usedFree?: boolean }) {
  return (
    <section className="results">
      <div className="box first-run">
        <span className="box-label">{usedFree ? "FREE CREDITS USED" : "START YOUR PLAN"}</span>
        <h2>{usedFree ? "You've used your free credits" : "Start Docketr to upload your papers"}</h2>
        <p>
          {usedFree
            ? `Thanks for trying Docketr. Keep going for $${PLUS_PRICE} a month: ${PLUS_CREDITS_PER_MONTH} credits every month, so every document is read, named and filed, and you can ask questions and get deadline reminders. Cancel anytime.`
            : `$${PLUS_PRICE} a month. Every document is read, named and filed, and you can ask questions and get deadline reminders. Cancel anytime.`}
        </p>
        {usedFree && (
          <p className="muted">
            Your {FREE_CREDITS} free credits were a one-time trial and don&apos;t reset.
          </p>
        )}
        {hasDocs && <p className="muted">You can still view, download and delete what you saved.</p>}
        <p>
          <Link href="/plan" className="link">See the plan and start →</Link>
        </p>
      </div>
    </section>
  );
}
