// Public terms of service page (works signed out). Plain words, and it says what the app really does today.
// If the plan, limits, billing or data handling change, change this page too.
import Link from "next/link";
import { PixelD } from "../detail";
import { FREE_CREDITS, FREE_TRIAL_ON, PLUS_CREDITS_PER_MONTH, PLUS_PRICE, CREDITS_PER_QUESTION, CREDITS_PER_UPLOAD } from "@/lib/plan";

export const metadata = { title: "Terms · Docketr" };

export default function Terms() {
  return (
    <main className="wrap prose terms">
      <header className="top">
        <Link href="/" className="brand">
          <PixelD />
          <span className="wordmark">docketr</span>
        </Link>
      </header>

      <h1>
        Terms of service. <em>The short version.</em>
      </h1>
      <p className="sub">
        Docketr is an early version, built and run by one person. These terms say how it works and what
        to expect. Last updated November 27, 2026.
      </p>

      <section className="terms-sec">
        <h2>Using Docketr</h2>
        <p>
          You are responsible for what you upload and for keeping your sign-in private. Only upload papers
          you have the right to keep and read, and don&apos;t use Docketr for anything illegal. Don&apos;t try
          to break it, overload it, or get at anyone else&apos;s documents.
        </p>
      </section>

      <section className="terms-sec">
        <h2>Your documents</h2>
        <p>
          Your documents stay yours. By uploading them you let Docketr store them and have an AI read them
          so it can name them, file them, answer your questions, remind you of deadlines and make the share
          links you ask for. Nothing else. How they are handled is described on the{" "}
          <Link href="/privacy" className="link">Privacy page</Link>.
        </p>
      </section>

      <section className="terms-sec">
        <h2>The AI can be wrong</h2>
        <p>
          Docketr reads your papers with AI, and AI makes mistakes. A date, amount or name may be read
          wrongly. Every detail shows the exact line it came from so you can check it against the original,
          and you should, before you rely on it. Docketr does not give legal, tax, medical or financial advice.
        </p>
        <p>
          Reminders are a helper, not a guarantee. An email can arrive late, not arrive, or land in spam,
          and a deadline can be read wrongly. Don&apos;t make Docketr your only way of meeting an important deadline.
        </p>
      </section>

      <section className="terms-sec">
        <h2>The plan, credits and billing</h2>
        <p>
          {FREE_TRIAL_ON &&
            `Every new account gets ${FREE_CREDITS} free credits to try Docketr, with no card needed. They are a one-time trial, don't reset and don't expire into a charge: nothing is billed unless you start the paid plan. `}
          Docketr has one paid plan: ${PLUS_PRICE} a month, billed monthly through Stripe. It includes {PLUS_CREDITS_PER_MONTH} credits
          a month. A question uses {CREDITS_PER_QUESTION} credit and a new document uses {CREDITS_PER_UPLOAD}. Credits reset on the 1st of
          each month, and unused credits don&apos;t carry over. If your use goes far beyond normal, Docketr may pause
          uploads and questions until the next month. You can still view, download and delete your documents.
        </p>
        <p>
          You can cancel any time in Settings. Your plan stays active until the end of the month you already paid for,
          and then it stops renewing. Payments are not refunded, including for a partly used month or unused credits.
          Without an active plan you can&apos;t upload documents, ask questions or get reminder emails, but you keep access
          to what you saved so you can view, download and delete it.
        </p>
      </section>

      <section className="terms-sec">
        <h2>Deleting your data and ending your account</h2>
        <p>
          You can download everything and delete your account and all your documents at any time in Settings.
          Docketr may suspend an account that breaks these terms or puts the service at risk.
        </p>
      </section>

      <section className="terms-sec">
        <h2>An early version, with no guarantees</h2>
        <p>
          Docketr is provided as it is. It can change, have bugs or be unavailable at times. Keep your original
          papers. To the extent the law allows, Docketr is not responsible for losses that come from relying on
          what it shows, from a missed or late reminder, or from a lost file.
        </p>
      </section>

      <section className="terms-sec">
        <h2>Changes to these terms</h2>
        <p>
          If these terms change in an important way, the date at the top will change and Docketr will tell you in the app.
        </p>
      </section>

      <section className="terms-sec">
        <h2>Questions</h2>
        <p>
          Use <b>Feedback</b> in the app and your message goes straight to the person who runs Docketr. For billing
          or account questions, you can also email{" "}
          <a href="mailto:helanwang_12@berkeley.edu" className="link">helanwang_12@berkeley.edu</a>.
        </p>
      </section>
    </main>
  );
}
