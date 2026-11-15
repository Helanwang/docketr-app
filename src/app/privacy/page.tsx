// Public privacy page (works signed out). Everything here describes what the app really does today.
// If you change how the app handles data, change this page too.
import Link from "next/link";
import { PixelD } from "../detail";

export const metadata = { title: "Privacy · Docketr" };

export default function Privacy() {
  return (
    <main className="wrap prose">
      <header className="top">
        <Link href="/" className="brand">
          <PixelD />
          <span className="wordmark">docketr</span>
        </Link>
      </header>

      <h1>
        Your papers are yours. <em>Here is what happens to them.</em>
      </h1>
      <p className="sub">
        Docketr is an early test version, built and run by one person. This page says, in plain words,
        what it keeps, who sees it, and how to remove it. Last updated November 11, 2026.
      </p>

      <section className="box">
        <span className="box-label">WHAT DOCKETR KEEPS</span>
        <ul>
          <li>Your email address and password. The password is handled by our sign-in provider and stored scrambled. We never see it.</li>
          <li>The photos and PDFs you upload.</li>
          <li>What is read from them: the text, dates, amounts, names and deadlines.</li>
          <li>Your questions and the answers you got.</li>
          <li>Your reminder setting, and a record of which reminders were already sent.</li>
        </ul>
      </section>

      <section className="box">
        <span className="box-label">WHO CAN SEE YOUR DOCUMENTS</span>
        <p>
          You. Other Docketr users cannot see them: the database itself refuses to show your files or
          details to anyone else, even if the app had a bug.
        </p>
        <p>
          The person running Docketr can technically reach the database to keep it working. They do not
          read your documents, and will not unless you ask for help.
        </p>
      </section>

      <section className="box">
        <span className="box-label">WHO ELSE HANDLES THEM TO DO THE JOB</span>
        <ul>
          <li>
            <b>Anthropic (Claude)</b> reads each upload and answers your questions. Under Anthropic&apos;s
            commercial terms, they do not use what is sent through their API to train their AI models by
            default. They may keep it for a limited time, for example for safety review, as their own policy describes.
          </li>
          <li>
            <b>Supabase</b> stores your account, your details, and your original files (in a private
            folder only you can open).
          </li>
          <li>
            <b>Resend</b> sends reminder emails. Each one contains the document name, the deadline, and
            the line it came from.
          </li>
        </ul>
        <p>Nobody else gets your data.</p>
      </section>

      <section className="box">
        <span className="box-label">WHAT DOCKETR NEVER DOES</span>
        <ul>
          <li>Sell your data or share it for advertising.</li>
          <li>Use your documents to train AI.</li>
          <li>Track you. The only cookies are the ones that keep you signed in.</li>
        </ul>
      </section>

      <section className="box">
        <span className="box-label">DELETING YOUR DATA</span>
        <ul>
          <li>The <b>Delete this document</b> button on a document removes its details and its original file.</li>
          <li>The <b>Delete</b> button on a History item removes that question and answer.</li>
          <li>You can turn reminder emails off any time in the Reminders tab.</li>
          <li>To delete your whole account and everything in it, use <b>Delete my account</b> in Settings. You can also download everything first.</li>
        </ul>
      </section>

      <section className="box">
        <span className="box-label">HONEST LIMITS</span>
        <ul>
          <li>AI can misread a document. Check important dates and amounts against your original before you rely on them.</li>
          <li>Docketr is not legal, tax, medical or immigration advice.</li>
          <li>This is an early test version. Keep your original papers.</li>
        </ul>
      </section>

      <p className="muted">If how Docketr handles data changes, this page changes first.</p>
    </main>
  );
}
