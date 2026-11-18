// Public share page: /s/<code>. Shows one shared answer or document, read-only, until the
// link expires or is turned off. No sign-in needed; it can only see what was shared
// (the frozen copy saved with the link), never the rest of the account.
import Link from "next/link";
import { createClient, supabaseConfigured } from "@/lib/supabase/server";
import { PixelD, type DetailItem } from "../../detail";
import { KeyDetails } from "../../key-details";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared with Docketr", robots: { index: false, follow: false } };

type Source = { doc_id: string; title: string; quote: string };
type Part = { text: string; sources: Source[] };
type AnswerPayload = { question: string; parts: Part[]; files: Record<string, { name: string; mime: string; url: string | null }> };
type DocPayload = { name: string; type: string; summary?: string; partial?: boolean; details: DetailItem[]; file?: { mime: string; url: string | null } };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="wrap share-page">
      <header className="top">
        <Link href="/" className="brand">
          <PixelD />
          <span className="wordmark">docketr</span>
        </Link>
      </header>
      {children}
      <p className="muted share-foot">
        Shared from Docketr, a private home for your important papers. This page is read-only.
      </p>
    </main>
  );
}

// The answer with small numbers after each fact, then the numbered sources below.
function SharedAnswer({ p }: { p: AnswerPayload }) {
  const list: Source[] = [];
  const num = (s: Source) => {
    let i = list.findIndex((x) => x.doc_id === s.doc_id && x.quote === s.quote);
    if (i === -1) i = list.push(s) - 1;
    return i + 1;
  };
  const marks = p.parts.map((part) => [...new Set(part.sources.map(num))]);
  return (
    <>
      <div className="box">
        <span className="box-label">QUESTION</span>
        <h2>{p.question}</h2>
        <p className="answer-text">
          {p.parts.map((part, i) => (
            <span key={i}>
              {part.text.replace(/\*\*/g, "").replace(/(^|\n)[ \t]*[-*] /g, "$1• ")}
              {marks[i].map((n) => (
                <a key={n} href={`#src-${n}`} className="cite">
                  {n}
                </a>
              ))}
            </span>
          ))}
        </p>
      </div>
      {list.length > 0 && (
        <div className="box">
          <span className="box-label">SOURCES</span>
          <div className="sources share-sources">
            {[...new Set(list.map((s) => s.doc_id))].map((docId) => {
              const inDoc = list.map((s, i) => ({ s, n: i + 1 })).filter((x) => x.s.doc_id === docId);
              const file = p.files[docId];
              return (
                <div key={docId} className="source-group">
                  <strong className="share-doc">{file?.name ?? inDoc[0].s.title}</strong>
                  <ol className="source-items">
                    {inDoc.map(({ s, n }) => (
                      <li key={n} id={`src-${n}`}>
                        <span className="sources-num">{n}</span>
                        <div className="source">“{s.quote.replace(/\s+/g, " ").trim()}”</div>
                      </li>
                    ))}
                  </ol>
                  {file?.url && (
                    <a href={file.url} target="_blank" rel="noreferrer" className="check-link">
                      View original ↗
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

function SharedDocument({ p }: { p: DocPayload }) {
  if (p.partial) {
    // A few picked details only (no summary, no original file).
    return (
      <>
        <div className="box">
          <span className="box-label">FROM {(p.type || "a document").toUpperCase()}</span>
          <h2>{p.name}</h2>
        </div>
        <KeyDetails details={p.details ?? []} plain />
      </>
    );
  }
  return (
    <>
      <div className="box">
        <span className="box-label">{(p.type || "document").toUpperCase()}</span>
        <h2>{p.name}</h2>
        <p>{p.summary}</p>
        {p.file?.url && (
          <p>
            <a className="check-link" href={p.file.url} target="_blank" rel="noreferrer">
              View original {p.file.mime?.startsWith("image/") ? "photo" : "PDF"} ↗
            </a>
          </p>
        )}
      </div>
      <KeyDetails details={p.details ?? []} />
    </>
  );
}

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!supabaseConfigured) return <Shell><div className="box">This link isn&apos;t available.</div></Shell>;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_share", { share_id: id });
  const share = !error && Array.isArray(data) ? data[0] : null;

  if (!share) {
    return (
      <Shell>
        <div className="box">
          <span className="box-label">LINK NOT AVAILABLE</span>
          <h2>This link has expired or was turned off.</h2>
          <p className="muted">Ask the person who sent it for a new one.</p>
        </div>
      </Shell>
    );
  }

  const until = new Date(share.expires_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  return (
    <Shell>
      <p className="share-note">
        Someone shared {share.kind === "answer" ? "this answer" : (share.payload as DocPayload).partial ? "a few details from a document" : "this document"} with you. The link works until {until}.
      </p>
      <div className="results share-body">
        {share.kind === "answer" ? <SharedAnswer p={share.payload as AnswerPayload} /> : <SharedDocument p={share.payload as DocPayload} />}
      </div>
    </Shell>
  );
}
