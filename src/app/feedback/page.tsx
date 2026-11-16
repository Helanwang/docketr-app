// The Feedback page: a simple form for anyone signed in. Messages are saved to the feedback table.
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { FeedbackForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Feedback · Docketr" };

export default async function FeedbackPage() {
  if (!supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <p className="sub">Tell us what&apos;s confusing, missing or broken. It goes straight to the person who runs Docketr, and every message is read.</p>
      <section className="results">
        <FeedbackForm />
      </section>
      <Footer />
    </main>
  );
}
