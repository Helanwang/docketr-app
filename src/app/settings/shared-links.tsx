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

  return (
    <>
      <div className="histlist-section" id="shared">
        <h3>SHARED LINKS ({shares?.length ?? 0})</h3>
      </div>
      {error && <div className="box error">Shared links aren&apos;t set up yet. Run supabase/update-10-shares.sql in the Supabase SQL Editor.</div>}
      {!error && (shares?.length ?? 0) === 0 && (
        <div className="box set-box"><p className="muted set-note">No links yet. Use “Share” on an answer or a document. Each link shows only what you picked.</p></div>
      )}
      {[["Working", working], ["Turned off or expired", off]].map(([title, list]) => {
        const items = list as NonNullable<typeof shares>;
        if (items.length === 0) return null;
        return (
          <div className="histlist-section" key={title as string}>
            <span className="set-sub">{title as string} ({items.length})</span>
            {items.map((s) => {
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
        );
      })}
    </>
  );
}
