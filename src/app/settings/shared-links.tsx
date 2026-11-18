// The "Shared links" section of Settings: every link you've made, how often it was opened,
// and a "Turn off link" button. Used inside the Settings page.
import { createClient } from "@/lib/supabase/server";
import { TurnOff } from "../shared/turn-off";

export async function SharedLinks() {
  const supabase = await createClient();
  const { data: shares, error } = await supabase
    .from("shares")
    .select("id, kind, title, expires_at, revoked, views, created_at")
    .order("created_at", { ascending: false });
  const now = Date.now();
  const fmt = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const isLive = (s: { revoked: boolean; expires_at: string }) => !s.revoked && new Date(s.expires_at).getTime() > now;
  const working = (shares ?? []).filter(isLive);
  const off = (shares ?? []).filter((s) => !isLive(s));

  // One row per link. Working links show first; turned-off and expired ones are tucked under
  // "Old links" (Helan, 2026-11-17).
  const rows = (items: NonNullable<typeof shares>) =>
    items.map((s) => {
      const live = isLive(s);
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
              <span className={`rem-due${live ? "" : " off"}`}>
                {s.revoked ? "Turned off" : live ? `Until ${fmt(s.expires_at)}` : `Expired ${fmt(s.expires_at)}`}
              </span>
              {live && <TurnOff id={s.id} />}
            </span>
          </div>
        </div>
      );
    });

  return (
    <>
      <div className="histlist-section" id="shared">
        <h3>SHARED LINKS ({working.length})</h3>
      </div>
      {error && <div className="box error">Shared links aren&apos;t set up yet. Run supabase/update-10-shares.sql in the Supabase SQL Editor.</div>}
      {!error && working.length === 0 && off.length === 0 && (
        <div className="box set-box"><p className="muted set-note">No links yet.</p></div>
      )}
      {working.length > 0 && <div className="histlist-section">{rows(working)}</div>}
      {off.length > 0 && (
        <details className="rem-fold">
          <summary>Old links ({off.length})</summary>
          <div className="histlist-section">{rows(off)}</div>
        </details>
      )}
    </>
  );
}
