// Account page: who you're signed in as, and the delete-everything button.
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../detail";
import { Footer } from "../footer";
import { DeleteAccount } from "./delete-account";

export const dynamic = "force-dynamic";

// PAUSED: the delete-account feature is built but switched off for now.
// To bring it back: set PAUSED to false, make the email in Header (detail.tsx) a link to /account again,
// run supabase/update-8-delete-account.sql, and update the privacy page wording.
const PAUSED = true;

export default async function AccountPage() {
  if (PAUSED || !supabaseConfigured) redirect("/");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  const { count: docs } = await supabase.from("documents").select("id", { count: "exact", head: true });

  return (
    <main className="wrap">
      <Header email={auth.user.email} />
      <h1>
        Your account. <em>Your data.</em>
      </h1>
      <p className="sub">
        Signed in as <b>{auth.user.email}</b> · {docs ?? 0} document{docs === 1 ? "" : "s"} saved. See{" "}
        <Link href="/privacy" className="link">what Docketr keeps</Link>.
      </p>
      <section className="results">
        <DeleteAccount />
      </section>
      <Footer />
    </main>
  );
}
