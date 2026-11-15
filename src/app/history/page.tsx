// The History tab: every question you've asked, with the answer and its sources.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { type Part } from "../answer-view";
import { HistoryList } from "./history-list";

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
    .limit(200);

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">Your past questions and answers, with the source lines. Only you can see this.</p>

      {error ? (
        <section className="results">
          <div className="box error">History isn&apos;t set up yet. Run supabase/update-3-history.sql in the Supabase SQL Editor.</div>
        </section>
      ) : (
        <HistoryList
          items={(items ?? []).map((q) => ({
            id: q.id as string,
            question: q.question as string,
            answer: q.answer as Part[],
            createdAt: q.created_at as string,
          }))}
        />
      )}
    </main>
  );
}
