// The page behind "Mark done or snooze" in a reminder email. Works without signing in:
// the link's signature (s) is checked on the server before anything is shown or changed.
import { createAdminClient } from "@/lib/supabase/admin";
import { deadlinesOf, prettyDay, statusMapOf, verifyDeadline, whenText } from "@/lib/reminders";
import { isKey, isUuid } from "@/lib/deadline-actions";
import { ManageButtons } from "./buttons";

export const dynamic = "force-dynamic";
export const metadata = { title: "Docketr reminder", robots: { index: false } };

export default async function ManagePage({ searchParams }: { searchParams: Promise<{ d?: string; k?: string; s?: string }> }) {
  const { d, k, s } = await searchParams;
  const ok = isUuid(d) && isKey(k) && typeof s === "string" && verifyDeadline(d, k, s);
  const admin = ok ? createAdminClient() : null;

  let item = null;
  if (ok && admin) {
    const [{ data: doc }, { data: st }] = await Promise.all([
      admin.from("documents").select("id, title, display_name, details").eq("id", d).maybeSingle(),
      admin.from("deadline_status").select("document_id, detail_key, status, snoozed_until").eq("document_id", d),
    ]);
    if (doc) item = deadlinesOf(doc, undefined, statusMapOf(st)).find((x) => String(x.index) === k) ?? null;
  }

  return (
    <main className="wrap">
      <p className="brand-line">docketr</p>
      {!item ? (
        <div className="box error">This link isn&apos;t valid anymore. Open Docketr and use the Reminders tab instead.</div>
      ) : (
        <section className="results">
          <span className="box-label">{item.docName}</span>
          <h1 className="rem-h">{item.label}{item.amount ? ` (${item.amount})` : ""}</h1>
          <p>
            <b>{whenText(item.daysLeft)}</b> · {prettyDay(item.date)}
          </p>
          <p className="source">↳ “{item.quote.replace(/\s+/g, " ").trim()}”</p>
          <ManageButtons d={d!} k={k!} s={s!} status={item.status} snoozedUntil={item.snoozedUntil} />
        </section>
      )}
    </main>
  );
}
