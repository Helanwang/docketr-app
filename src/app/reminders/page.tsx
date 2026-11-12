// The Reminders tab: your upcoming deadlines, the on/off switch, and a test-email button.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { deadlinesOf, resendReady, today, whenText } from "@/lib/reminders";
import { Header } from "../detail";
import { Footer } from "../footer";
import { Quote } from "../quote";
import { RemindersPanel } from "./panel";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: docs } = await supabase.from("documents").select("id, title, display_name, details");
  const now = today();
  const all = (docs ?? []).flatMap((d) => deadlinesOf(d, now)).sort((a, b) => a.daysLeft - b.daysLeft);
  const upcoming = all.filter((d) => d.daysLeft >= 0);
  const past = all.filter((d) => d.daysLeft < 0).reverse().slice(0, 5);

  // No profile row yet means reminders are on. An error means update-6 hasn't been run.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("reminders_enabled")
    .maybeSingle();
  const enabled = profile?.reminders_enabled ?? true;

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">
        Docketr emails you 7 days and 1 day before each deadline it found, at about 8am Pacific, with the
        exact line from your document.
      </p>

      {profileError && (
        <div className="box error">
          Reminders aren&apos;t set up yet. Run supabase/update-6-reminders.sql in the Supabase SQL Editor.
        </div>
      )}

      <RemindersPanel enabled={enabled} resendReady={resendReady()} disabled={Boolean(profileError)} />

      <section className="results">
        <span className="box-label">COMING UP ({upcoming.length})</span>
        {upcoming.length === 0 && (
          <p className="muted">No upcoming deadlines. Upload a document with a dated deadline and it shows up here.</p>
        )}
        {upcoming.map((d) => (
          <Link key={`${d.docId}-${d.index}`} href={`/documents/${d.docId}`} className="box row">
            <span className="box-label">
              {whenText(d.daysLeft).toUpperCase()} · {d.date}
            </span>
            <strong>{d.label}: {d.value}</strong>
            <span className="muted">{d.docName}</span>
            <span className="source">↳ <Quote text={d.quote} /></span>
          </Link>
        ))}

        {past.length > 0 && (
          <>
            <span className="box-label" style={{ marginTop: 12 }}>RECENTLY PASSED</span>
            {past.map((d) => (
              <Link key={`${d.docId}-${d.index}`} href={`/documents/${d.docId}`} className="box row passed">
                <span className="box-label">{whenText(d.daysLeft).toUpperCase()} · {d.date}</span>
                <strong>{d.label}: {d.value}</strong>
                <span className="muted">{d.docName}</span>
              </Link>
            ))}
          </>
        )}
      </section>

      <Footer />
    </main>
  );
}
