// Shared links: every link you've made, how many times it was opened, and a "Turn off" button.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { TurnOff } from "./turn-off";

export const dynamic = "force-dynamic";

export default async function SharedPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: shares, error } = await supabase
    .from("shares")
    .select("id, kind, title, expires_at, revoked, views, created_at")
    .order("created_at", { ascending: false });
  const now = Date.now();
  const fmt = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">Private links you&apos;ve shared. Each one shows only the answer or document you picked.</p>

      {error && (
        <div className="box error">Shared links aren&apos;t set up yet. Run supabase/update-10-shares.sql in the Supabase SQL Editor.</div>
      )}
      {!error && shares?.length === 0 && (
        <p className="muted">No links yet. Use “Share” on an answer or a document.</p>
      )}

      {/* Same look as History and Reminders: a title per group, one box per link. */}
      {[
        ["WORKING", (shares ?? []).filter((s) => !s.revoked && new Date(s.expires_at).getTime() > now)],
        ["TURNED OFF OR EXPIRED", (shares ?? []).filter((s) => s.revoked || new Date(s.expires_at).getTime() <= now)],
      ].map(([title, list]) => {
        const items = list as NonNullable<typeof shares>;
        if (items.length === 0) return null;
        return (
          <section className="results histlist" key={title as string}>
            <div className="histlist-box">
              <div className="histlist-section">
                <h3>
                  {title as string} ({items.length})
                </h3>
              </div>
              <div className="histlist-section">
                {items.map((s) => {
                  const live = !s.revoked && new Date(s.expires_at).getTime() > now;
                  return (
                    <div key={s.id} className={`box histlist-item share-item${live ? "" : " passed"}`}>
                      <div className="histlist-row share-static">
                        <span className="histlist-main">
                          <strong>{s.title}</strong>
                          <span className="histlist-preview">
                            {s.kind === "answer" ? "Answer" : "Document"} · opened {s.views} {s.views === 1 ? "time" : "times"} · made {fmt(s.created_at)}
                          </span>
                        </span>
                        <span className="histlist-meta">
                          <span className={`rem-due${live ? "" : " late"}`}>
                            {s.revoked ? "Turned off" : live ? `Until ${fmt(s.expires_at)}` : `Expired ${fmt(s.expires_at)}`}
                          </span>
                          {live && <TurnOff id={s.id} />}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })}
    </main>
  );
}
