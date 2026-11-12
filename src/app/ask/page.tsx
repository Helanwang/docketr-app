// The Ask tab: ask a question across all your saved documents.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { Ask } from "../ask";

export const dynamic = "force-dynamic";

export default async function AskPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { count } = await supabase.from("documents").select("id", { count: "exact", head: true });

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">
        Ask a question about your saved documents. Every answer comes with the exact line it came from.
      </p>
      <Ask hasDocs={(count ?? 0) > 0} />
      <Footer />
    </main>
  );
}
