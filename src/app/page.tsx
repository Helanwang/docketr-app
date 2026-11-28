// Documents tab: upload a new document and see your saved ones as a list, or as folders
// (/?view=folders, which used to be the Files tab).
import { redirect } from "next/navigation";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { Header } from "./detail";
import { Uploader, UploadBar, UploadProgress } from "./uploader";
import { PendingUploads } from "./pending-uploads";
import { DocumentList, type ListDoc } from "./document-list";
import { FirstRun } from "./first-run";
import { PlanRequired } from "./plan-required";
import { CREDITS_PER_QUESTION, getPlan, hasAccess } from "@/lib/plan";
import { getUsage } from "@/lib/usage";
import { splitArea } from "@/lib/organize";
import { FoldersView } from "./folders-view";
import { ViewSwitch } from "./view-switch";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = (await searchParams).view === "folders" ? "folders" : "list";
  if (!supabaseConfigured) {
    return (
      <main className="wrap">
        <Header />
        <div className="box">
          <span className="box-label">SETUP</span>
          Supabase isn&apos;t connected yet. Follow the Supabase steps in README.md, add the two keys to
          .env.local, then restart the app.
        </div>
      </main>
    );
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");

  // The database lock (RLS) means this can only ever return this user's own rows.
  // Try with the clean-name column; fall back if the folders update hasn't been run yet.
  type Doc = {
    id: string;
    title: string;
    display_name: string | null;
    one_liner?: string | null;
    document_type: string;
    summary: string;
    details: { kind: string; label?: string; date_iso?: string | null }[];
    created_at: string;
    folder_path?: string[] | null;
  };
  // Newest columns first; each fallback skips a column whose update hasn't been run yet.
  let first: { data: unknown[] | null; error: unknown } = await supabase
    .from("documents")
    .select("id, title, display_name, one_liner, document_type, summary, details, created_at, folder_path")
    .order("created_at", { ascending: false });
  if (first.error) {
    first = await supabase
      .from("documents")
      .select("id, title, display_name, document_type, summary, details, created_at")
      .order("created_at", { ascending: false });
  }
  let docs = first.data as Doc[] | null;
  if (first.error) {
    const old = await supabase
      .from("documents")
      .select("id, title, document_type, summary, details, created_at")
      .order("created_at", { ascending: false });
    docs = (old.data ?? []).map((d) => ({ ...d, display_name: null, details: d.details as { kind: string }[] }));
  }
  const list = docs ?? [];
  // What the list needs per document: area for the filter, and the soonest upcoming deadline.
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const listDocs: ListDoc[] = list.map((d) => {
    const deadlines = (d.details ?? []).filter((x) => x.kind === "deadline");
    const upcoming = deadlines
      .map((x) => ({
        label: x.label ?? "Deadline",
        date: x.date_iso ?? "",
        days: x.date_iso ? Math.round((new Date(`${x.date_iso}T00:00:00`).getTime() - today.getTime()) / 86400000) : NaN,
      }))
      .filter((x) => Number.isFinite(x.days) && x.days >= 0)
      .sort((a, b) => a.days - b.days);
    return {
      id: d.id,
      name: d.display_name || d.title,
      line: d.one_liner || d.summary,
      type: d.document_type,
      createdAt: d.created_at,
      area: splitArea(d.folder_path ?? null)?.[0] ?? null,
      next: upcoming[0] ?? null,
      deadlines: deadlines.length,
    };
  });
  // Files still being read at half price (empty if update-11 hasn't been run yet).
  const { data: pendingRows } = await supabase
    .from("pending_uploads")
    .select("id, file_name, status, error")
    .order("created_at", { ascending: true });
  const pending = (pendingRows ?? []) as { id: string; file_name: string; status: "reading" | "failed"; error: string | null }[];

  // No plan, no uploads: show how to start one instead of the upload box. Free-trial accounts keep the upload
  // box until their free credits are gone; then they see the upgrade (Helan, 2026-11-27).
  const plan = await getPlan(auth.user);
  const freeUsage = plan.kind === "free" ? await getUsage(supabase, new Date(), plan) : null;
  const usedFree = plan.kind === "free" && freeUsage !== null && freeUsage.left < CREDITS_PER_QUESTION;
  const canUse = hasAccess(plan) && !usedFree;

  return (
    <main className={view === "folders" ? "wrap wide" : "wrap"}>
      <Header email={auth.user.email} />

      {!canUse ? (
        <PlanRequired hasDocs={listDocs.length > 0} usedFree={usedFree} />
      ) : (
        <>
          {listDocs.length === 0 && pending.length === 0 && <FirstRun />}

          {/* New accounts get the big upload box; once there are documents, a slim full-width
              upload bar (Helan, 2026-11-17). */}
          {listDocs.length === 0 ? (
            <Uploader />
          ) : (
            <>
              <UploadBar />
              <UploadProgress />
            </>
          )}
          <PendingUploads items={pending} />
        </>
      )}

      {view === "folders" ? (
        <FoldersView supabase={supabase} />
      ) : (
        <DocumentList docs={listDocs} switcher={<ViewSwitch view="list" />} />
      )}

    </main>
  );
}
