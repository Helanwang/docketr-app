// "Check original": the real file, large, with a quote from Docketr's typed-up copy
// highlighted on the actual page when the file has searchable text (most PDFs).
// Photos and scanned PDFs have no text on the page, so they're shown for comparing by eye.
// URL: /documents/<id>/check?q=<the quote>
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "../../../detail";
import { CheckOriginal } from "./check-original";

export const dynamic = "force-dynamic";

export default async function CheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  if (!supabaseConfigured) redirect("/");
  const { id } = await params;
  const { q = "" } = await searchParams;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  // RLS: someone else's document id simply returns nothing.
  const { data: doc } = await supabase
    .from("documents")
    .select("title, display_name, mime_type, file_path")
    .eq("id", id)
    .single();
  if (!doc) notFound();

  const { data: signed } = await supabase.storage.from("documents").createSignedUrl(doc.file_path, 3600);

  return (
    <main className="wrap wide">
      <Header email={auth.user.email} />
      <Link href={`/documents/${id}`} className="link">
        ← {doc.display_name || doc.title}
      </Link>
      <CheckOriginal fileUrl={signed?.signedUrl ?? null} mimeType={doc.mime_type} quote={q} />
    </main>
  );
}
