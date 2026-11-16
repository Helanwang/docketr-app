// The Reminders tab: your upcoming deadlines, the on/off switch, and a test-email button.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { dedupeDeadlines, deadlinesOf, prettyDay, resendReady, statusMapOf, today, whenText, type Deadline } from "@/lib/reminders";
import { Header } from "../detail";
import { Footer } from "../footer";
import { RemindersPanel } from "./panel";
import { DeadlineCard, type CardItem } from "./deadline-card";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: docs } = await supabase.from("documents").select("id, title, display_name, details");
  const now = today();
  // No status table yet means update-12 hasn't been run: show everything as open, no buttons.
  const { data: st, error: statusError } = await supabase.from("deadline_status").select("document_id, detail_key, status, snoozed_until");
  const statuses = statusMapOf(statusError ? [] : st);
  const all = dedupeDeadlines(
    (docs ?? []).flatMap((d) => deadlinesOf(d, now, statuses)).sort((a, b) => a.daysLeft - b.daysLeft),
  );

  const card = (d: Deadline): CardItem => ({
    kind: d.kind, docId: d.docId, index: d.index, docName: d.docName, label: d.label, value: d.value, amount: d.amount,
    quote: d.quote, when: whenText(d.daysLeft), dateText: prettyDay(d.date), daysLeft: d.daysLeft,
    status: d.status, snoozedUntil: d.snoozedUntil,
  });
  // Open deadlines that are overdue or due within a week need you now; the rest can wait.
  const open = all.filter((d) => d.status === "open");
  // Overdue by more than 2 weeks is old news: tucked away so it doesn't bury what's coming up.
  const pastDue = open.filter((d) => d.daysLeft < -14);
  const needsAction = open.filter((d) => d.daysLeft >= -14 && d.daysLeft <= 7);
  const later = open.filter((d) => d.daysLeft > 7);
  const snoozed = all.filter((d) => d.status === "snoozed");
  const done = all.filter((d) => d.status === "done").slice(-10).reverse();

  // No profile row yet means reminders are on. An error means update-6 hasn't been run.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("reminders_enabled")
    .maybeSingle();
  const enabled = profile?.reminders_enabled ?? true;

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <h1 className="page-title">Reminders</h1>
      <p className="sub">
        Docketr emails you 7 days and 1 day before each deadline and key date it found (like an expiry or an appointment), around 8–9am Pacific, with the
        exact line from your document. Mark a deadline done and it stops reminding you.
      </p>

      {profileError && (
        <div className="box error">
          Reminders aren&apos;t set up yet. Run supabase/update-6-reminders.sql in the Supabase SQL Editor.
        </div>
      )}

      <RemindersPanel enabled={enabled} resendReady={resendReady()} disabled={Boolean(profileError)} />

      {statusError && (
        <div className="box error">
          Done and Snooze aren&apos;t set up yet. Run supabase/update-12-deadline-status.sql in the Supabase SQL Editor.
        </div>
      )}

      {all.length === 0 && (
        <p className="muted">No deadlines yet. Upload a document with a dated deadline and it shows up here.</p>
      )}

      {[
        ["DUE SOON", needsAction, "Nothing due in the next week."],
        ["LATER", later, null],
        ["SNOOZED", snoozed, null],
        ["PAST DUE", pastDue, null],
        ["DONE", done, null],
      ].map(([title, list, empty]) => {
        const items = list as Deadline[];
        if (items.length === 0 && !(empty && all.length > 0)) return null;
        const rows = (
          <div className="histlist-section">
            {items.length === 0 && <p className="muted">{empty as string}</p>}
            {items.map((d) => (
              <DeadlineCard key={`${d.docId}-${d.index}`} item={card(d)} canEdit={!statusError} />
            ))}
          </div>
        );
        return (
          <section className="results histlist" key={title as string}>
            <div className="histlist-box">
              {title === "PAST DUE" ? (
                <details className="rem-fold">
                  <summary>
                    {title as string} ({items.length}) · more than 2 weeks overdue
                  </summary>
                  {rows}
                </details>
              ) : (
                <>
                  <div className="histlist-section">
                    <h3>
                      {title as string} ({items.length})
                    </h3>
                  </div>
                  {rows}
                </>
              )}
            </div>
          </section>
        );
      })}

      <Footer />
    </main>
  );
}
