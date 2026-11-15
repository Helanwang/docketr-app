// The History tab: every question you've asked, with the answer and its sources.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { DeleteQuestion } from "./delete-question";
import { AnswerView, type Part } from "../answer-view";

export const dynamic = "force-dynamic";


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
              <AnswerView parts={q.answer as Part[]} id={`h${q.id}`} question={q.question} />
              <DeleteQuestion id={q.id} />
            </div>
          </details>
        ))}
      </section>
    </main>
  );
}
