// The History tab: every question you've asked, with the answer and its sources.
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { DeleteQuestion } from "./delete-question";
import { Quote } from "../quote";

export const dynamic = "force-dynamic";

type Part = { text: string; sources: { doc_id: string; title: string; quote: string }[] };

export default async function HistoryPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { data: items, error } = await supabase
    .from("questions")
    .select("id, question, answer, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">Your past questions and answers, with the source lines. Only you can see this.</p>

      <section className="results">
        <span className="box-label">HISTORY ({items?.length ?? 0})</span>
        {error && (
          <div className="box error">
            History isn&apos;t set up yet. Run supabase/update-3-history.sql in the Supabase SQL Editor.
          </div>
        )}
        {!error && items?.length === 0 && <p className="muted">No questions yet. Ask one in the Ask tab.</p>}
        {items?.map((q) => (
          <details key={q.id} className="box hist">
            <summary>
              <span className="hist-q">{q.question}</span>
              <span className="hist-date">
                {new Date(q.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </span>
            </summary>
            <div className="hist-body">
              {(q.answer as Part[]).map((p, i) => (
                <div key={i} className="answer-part">
                  <p>{p.text}</p>
                  {p.sources.map((s, j) => (
                    <div key={j} className="source">
                      ↳ <Quote text={s.quote} /> ·{" "}
                      <Link href={`/documents/${s.doc_id}`} className="link">{s.title}</Link>
                    </div>
                  ))}
                </div>
              ))}
              <DeleteQuestion id={q.id} />
            </div>
          </details>
        ))}
      </section>
    </main>
  );
}
