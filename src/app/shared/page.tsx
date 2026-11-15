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

      <section className="results">
        <span className="box-label">SHARED LINKS ({shares?.length ?? 0})</span>
        {error && (
          <div className="box error">Shared links aren&apos;t set up yet. Run supabase/update-10-shares.sql in the Supabase SQL Editor.</div>
        )}
        {!error && shares?.length === 0 && (
          <p className="muted">No links yet. Use “Share” on an answer or a document.</p>
        )}
        {shares?.map((s) => {
          const live = !s.revoked && new Date(s.expires_at).getTime() > now;
          const status = s.revoked ? "Turned off" : live ? `Works until ${fmt(s.expires_at)}` : `Expired ${fmt(s.expires_at)}`;
          return (
            <div key={s.id} className={`box share-row ${live ? "" : "is-off"}`}>
              <span className="box-label">
                {s.kind === "answer" ? "ANSWER" : "DOCUMENT"} · {status.toUpperCase()}
              </span>
              <strong>{s.title}</strong>
              <span className="muted">
                Opened {s.views} {s.views === 1 ? "time" : "times"} · made {fmt(s.created_at)}
              </span>
              {live && <TurnOff id={s.id} />}
            </div>
          );
        })}
      </section>
    </main>
  );
}
