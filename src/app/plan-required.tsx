// Shown on the Documents page when there is no active plan (instead of the upload box).
import Link from "next/link";
import { PLUS_PRICE } from "@/lib/plan";

export function PlanRequired({ hasDocs }: { hasDocs: boolean }) {
  return (
    <section className="results">
      <div className="box first-run">
        <span className="box-label">START YOUR PLAN</span>
        <h2>Start Docketr to upload your papers</h2>
        <p>
          ${PLUS_PRICE} a month. Every document is read, named and filed, and you can ask questions and get deadline reminders. Cancel anytime.
        </p>
        {hasDocs && <p className="muted">You can still view, download and delete what you saved.</p>}
        <p>
          <Link href="/plan" className="link">See the plan and start →</Link>
        </p>
      </div>
    </section>
  );
}
