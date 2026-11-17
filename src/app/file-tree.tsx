"use client";

// The Files explorer: folder tree on the left, the paper itself on the right.
// Hover a document to preview it; click to pin it (so you can move the mouse onto the preview).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export type TreeDoc = {
  id: string;
  title: string;
  display_name: string | null;
  document_type: string;
  created_at: string;
  details: { kind: string; label?: string; value?: string }[];
  folder_path: string[] | null;
  mime_type: string;
  url: string | null; // short-lived private link to the original file
};

type Node = { name: string; children: Map<string, Node>; docs: TreeDoc[] };

// Saved names carry their date in different places ("2025-05 Clark County Immunization Report",
// "IRS Wage and Income Transcript 2024", "Financial Aid Summary 2025-26", or none). The tree shows
// every name the same way: the name, then (only when needed, see needsDate) the date after it in
// brackets, "Month Year" when the month is known: "Official Transcript (Jan 2025)" (Helan, 2026-11-17).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function splitName(name: string, details: TreeDoc["details"] = []): { name: string; date: string | null } {
  // 1. Date in front: "2025-05 Name" or "2025 Name".
  const front = name.match(/^(\d{4})(?:-(\d{2}))?(?:-\d{2})?\s+(.+)$/);
  const rest = front ? front[3] : name;
  // 2. A year (or school/aid year like 2025-26) at the end: "Transcript 2024". This is the year the
  //    paper is about (tax year, aid year), so it wins over the date in front (when it was printed).
  const end = rest.match(/^(.+?)\s+\(?((?:19|20)\d{2}(?:\s*[-–]\s*(?:\d{4}|\d{2}))?)\)?$/);
  if (end) return { name: end[1], date: end[2].replace(/\s*[-–]\s*/, "-") };
  if (front) {
    const month = front[2] ? MONTHS[Number(front[2]) - 1] : undefined;
    return { name: rest, date: month ? `${month} ${front[1]}` : front[1] };
  }
  // 3. No date in the name: the tax or aid year from the saved details ("Tax period requested: 12-31-2023").
  const yearDetail = details.find((x) => /tax (year|period)|aid year|academic year/i.test(x.label ?? ""));
  const year = yearDetail?.value?.match(/(?:19|20)\d{2}(?!.*(?:19|20)\d{2})/)?.[0];
  return { name, date: year ?? null };
}

// A date is shown only when it tells papers apart or matters on its own: school and tax papers
// (transcripts, financial aid, tax forms come every year), and any document with another of the
// same kind (same type or same name) in its folder. Everything else shows just its name.
const DATED_AREAS = ["school", "taxes"];
function needsDate(d: TreeDoc, siblings: TreeDoc[]) {
  if (DATED_AREAS.includes((d.folder_path?.[0] ?? "").toLowerCase())) return true;
  const name = splitName(d.display_name || d.title).name.toLowerCase();
  const type = (d.document_type || "").toLowerCase().trim();
  return siblings.some(
    (o) =>
      o.id !== d.id &&
      (splitName(o.display_name || o.title).name.toLowerCase() === name || (type !== "" && type !== "other" && (o.document_type || "").toLowerCase().trim() === type)),
  );
}

function newNode(name: string): Node {
  return { name, children: new Map(), docs: [] };
}

// The tree shows two levels, area › folder (Helan, 2026-11-17). Saved paths still carry the
// year as a third part; it just isn't shown as its own folder any more.
const SHOWN_LEVELS = 2;

function buildTree(docs: TreeDoc[], made: string[][]): Node {
  const root = newNode("");
  // Folders you created show up even when nothing is inside yet.
  for (const path of made) {
    let node = root;
    for (const part of path.slice(0, SHOWN_LEVELS)) {
      if (!node.children.has(part)) node.children.set(part, newNode(part));
      node = node.children.get(part)!;
    }
  }
  for (const d of docs) {
    let node = root;
    for (const part of (d.folder_path ?? ["Not filed yet"]).slice(0, SHOWN_LEVELS)) {
      if (!node.children.has(part)) node.children.set(part, newNode(part));
      node = node.children.get(part)!;
    }
    node.docs.push(d);
  }
  return root;
}

function count(node: Node): number {
  let n = node.docs.length;
  for (const c of node.children.values()) n += count(c);
  return n;
}

// Years newest first; everything else A to Z. "Undated" / "Other" / "Not filed yet" last.
function sortedChildren(node: Node): Node[] {
  return [...node.children.values()].sort((a, b) => {
    const ay = /^\d{4}$/.test(a.name), by = /^\d{4}$/.test(b.name);
    if (ay && by) return b.name.localeCompare(a.name);
    const last = ["Undated", "Other", "Not filed yet"];
    if (last.includes(a.name)) return 1;
    if (last.includes(b.name)) return -1;
    return a.name.localeCompare(b.name);
  });
}

type Handlers = {
  activeId: string | null;
  pinnedId: string | null;
  onEnter: (id: string) => void;
  onLeave: () => void;
  onPin: (id: string) => void;
  // Reorganizing: drag a document onto a folder, or rename a folder.
  onDragDoc: (id: string | null) => void;
  onDropOn: (path: string[]) => void;
  onRename: (path: string[], to: string) => Promise<void>;
  onDeleteFolder: (path: string[]) => Promise<void>;
  dragging: string | null;
};

function RenameFolder({ path, h, onClose, empty }: { path: string[]; h: Handlers; onClose: () => void; empty: boolean }) {
  const [name, setName] = useState(path[path.length - 1]);
  const [busy, setBusy] = useState(false);
  const stop = (e: React.SyntheticEvent) => {
    e.preventDefault(); // the row is a <summary>: don't let clicks fold the folder
    e.stopPropagation();
  };
  async function save() {
    setBusy(true);
    await h.onRename(path, name);
    setBusy(false);
    onClose();
  }
  return (
    <span className="tree-rename-form" onClick={stop} onDoubleClick={stop}>
      <input
        autoFocus
        onFocus={(e) => e.target.select()}
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation(); // Space would otherwise fold the folder
          if (e.key === "Enter") save();
          if (e.key === "Escape") onClose();
        }}
        aria-label="New folder name"
      />
      <button type="button" className="link" disabled={busy || !name.trim()} onClick={(e) => { stop(e); save(); }}>
        {busy ? "Saving…" : "Save"}
      </button>
      <button type="button" className="link" onClick={(e) => { stop(e); onClose(); }}>Cancel</button>
      {empty && (
        <button
          type="button"
          className="link tree-delete"
          disabled={busy}
          onClick={async (e) => {
            stop(e);
            setBusy(true);
            await h.onDeleteFolder(path);
            setBusy(false);
            onClose();
          }}
        >
          Delete folder
        </button>
      )}
    </span>
  );
}

function Folder({ node, depth, path, h, openAll }: { node: Node; depth: number; path: string[]; h: Handlers; openAll?: boolean }) {
  const [over, setOver] = useState(false);
  const [editing, setEditing] = useState(false);
  const real = node.name !== "Not filed yet"; // the "Not filed yet" pile isn't a real folder
  const folder = (
    <details className={`tree-folder${depth === 0 ? " tree-top" : ""}${over ? " drop-over" : ""}`} open={openAll || depth < 3}>
      <summary
        style={{ "--d": depth } as React.CSSProperties}
        onDragOver={(e) => {
          if (!h.dragging || !real) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        // Rename like in Finder: double-click the folder, or right-click it.
        onDoubleClick={(e) => {
          if (!real) return;
          e.preventDefault();
          setEditing(true);
        }}
        onContextMenu={(e) => {
          if (!real) return;
          e.preventDefault();
          setEditing(true);
        }}
        title={real ? "Double-click or right-click to rename" : undefined}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (h.dragging && real) h.onDropOn(path);
        }}
      >
        {editing ? <RenameFolder path={path} h={h} empty={count(node) === 0 && node.children.size === 0} onClose={() => setEditing(false)} /> : <span className="tree-name">{node.name}</span>}
        <span className="tree-count">{count(node)}</span>
      </summary>
      <div className="tree-kids">
        {node.docs.length === 0 && node.children.size === 0 && real && <p className="tree-empty">Empty. Drag a document here.</p>}
        {sortedChildren(node).map((c) => (
          <Folder key={c.name} node={c} depth={depth + 1} path={[...path, c.name]} h={h} openAll={openAll} />
        ))}
        {node.docs.map((d) => (
          <button
            key={d.id}
            type="button"
            className={`tree-doc ${h.activeId === d.id ? "active" : ""} ${h.pinnedId === d.id ? "pinned" : ""}`}
            style={{ "--d": depth + 1 } as React.CSSProperties}
            onMouseEnter={() => h.onEnter(d.id)}
            onMouseLeave={h.onLeave}
            onFocus={() => h.onEnter(d.id)}
            onClick={() => h.onPin(d.id)}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", d.id);
              e.dataTransfer.effectAllowed = "move";
              h.onDragDoc(d.id);
            }}
            onDragEnd={() => h.onDragDoc(null)}
          >
            {(() => {
              const n = splitName(d.display_name || d.title, d.details);
              return (
                <>
                  <span className="tree-docname">
                    {n.name}
                    {n.date && needsDate(d, node.docs) && <span className="tree-docdate"> ({n.date})</span>}
                  </span>
                </>
              );
            })()}
          </button>
        ))}
      </div>
    </details>
  );
  // Each top-level area gets its own box, like the items in History.
  return depth === 0 ? <div className="box tree-area">{folder}</div> : folder;
}

// "Move to…": pick or type an area and a folder. New names make new folders. The document keeps
// its saved year (no longer shown as a folder level).
function MovePanel({ doc, docs, areas, onSave, onCancel }: { doc: TreeDoc; docs: TreeDoc[]; areas: string[]; onSave: (path: string[]) => Promise<void>; onCancel: () => void }) {
  const cur = doc.folder_path ?? [];
  const [area, setArea] = useState(cur[0] ?? "");
  const [topic, setTopic] = useState(cur[1] ?? "");
  const year = cur[2] ?? "";
  const [busy, setBusy] = useState(false);

  const allAreas = [...new Set([...areas, ...docs.flatMap((d) => (d.folder_path?.[0] ? [d.folder_path[0]] : []))])];
  const topics = [...new Set(docs.flatMap((d) => (d.folder_path && d.folder_path[0] === area && d.folder_path[1] ? [d.folder_path[1]] : [])))];
  // The year is kept only when there's a folder to keep it in (a level can't be skipped).
  const path = (topic.trim() ? [area, topic, year] : [area]).map((x) => x.trim()).filter(Boolean);
  const valid = area.trim() !== "";

  async function go() {
    setBusy(true);
    await onSave(path);
    setBusy(false);
  }

  return (
    <div className="move-panel">
      <span className="box-label">MOVE TO</span>
      <label>
        Area
        <input list="mv-areas" value={area} maxLength={60} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Health" />
      </label>
      <label>
        Folder <span className="muted">(optional)</span>
        <input list="mv-topics" value={topic} maxLength={60} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Dental" />
      </label>
      <datalist id="mv-areas">{allAreas.map((a) => <option key={a} value={a} />)}</datalist>
      <datalist id="mv-topics">{topics.map((a) => <option key={a} value={a} />)}</datalist>
      <p className="muted">Pick a name from the list, or type a new one to make a new folder.</p>
      <div className="move-actions">
        <button type="button" className="primary" disabled={!valid || busy} onClick={go}>{busy ? "Moving…" : "Move"}</button>
        <button type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}

// "+ New folder": type a name and choose where it goes (top level, or inside an existing folder).
function NewFolder({ docs, made, ready, onCreate }: { docs: TreeDoc[]; made: string[][]; ready: boolean; onCreate: (path: string[]) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [busy, setBusy] = useState(false);

  // Every existing folder that can still hold a sub-folder (two levels shown: area › folder).
  const parents = new Map<string, string[]>();
  for (const p of [...docs.flatMap((d) => (d.folder_path ? [d.folder_path] : [])), ...made]) {
    for (let n = 1; n < SHOWN_LEVELS && n <= p.length; n++) parents.set(p.slice(0, n).join("\u0001"), p.slice(0, n));
  }
  const options = [...parents.entries()].sort((a, b) => a[1].join(" ").localeCompare(b[1].join(" ")));

  if (!open) {
    return (
      <button type="button" className="link tree-new" onClick={() => setOpen(true)}>+ New folder</button>
    );
  }
  async function create() {
    setBusy(true);
    const path = [...(parent ? parent.split("\u0001") : []), name.trim()];
    if (await onCreate(path)) {
      setName("");
      setOpen(false);
    }
    setBusy(false);
  }
  return (
    <div className="new-folder">
      <span className="box-label">NEW FOLDER</span>
      {!ready && <p className="muted">Run supabase/update-14-folders.sql in Supabase first, so new folders can be saved.</p>}
      <label>
        Name
        <input autoFocus value={name} maxLength={60} placeholder="e.g. Dental" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && create()} />
      </label>
      <label>
        Put it in
        <select value={parent} onChange={(e) => setParent(e.target.value)}>
          <option value="">Top level (a new area)</option>
          {options.map(([key, p]) => (
            <option key={key} value={key}>{p.join(" › ")}</option>
          ))}
        </select>
      </label>
      <div className="move-actions">
        <button type="button" className="primary" disabled={!name.trim() || busy} onClick={create}>{busy ? "Creating…" : "Create"}</button>
        <button type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}

export function FilesExplorer({ docs, areas, made, foldersReady }: { docs: TreeDoc[]; areas: string[]; made: string[][]; foldersReady: boolean }) {
  const router = useRouter();
  const [dragging, setDragging] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [moving, setMoving] = useState(false);
  const [note, setNote] = useState("");
  const [pinned, setPinned] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Small delays so the preview doesn't flicker while the mouse moves across rows.
  const onEnter = (id: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHover(id), 120);
  };
  const onLeave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHover(null), 250);
  };

  const activeId = hover ?? pinned;
  const active = docs.find((d) => d.id === activeId) ?? null;
  // Search: every word must appear in the document's name, type, folder or extracted details.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const shown = searching
    ? docs.filter((d) => {
        const hay = [d.display_name, d.title, d.document_type, (d.folder_path ?? []).join(" "), d.details.map((x) => `${x.label ?? ""} ${x.value ?? ""}`).join(" ")]
          .join(" ")
          .toLowerCase();
        return words.every((w) => hay.includes(w));
      })
    : docs;
  // While searching, show only folders that hold a match (and empty folders you made are hidden).
  const root = buildTree(shown, searching ? [] : made);
  async function call(url: string, body: unknown, okText: string): Promise<boolean> {
    setNote("");
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setNote(data.error ?? "Something went wrong.");
      return false;
    }
    setNote(okText);
    router.refresh();
    return true;
  }
  const moveDoc = (id: string, path: string[]) => call("/api/files/move", { ids: [id], path }, `Moved to ${path.join(" › ")}.`);

  const handlers: Handlers = {
    activeId,
    pinnedId: pinned,
    onEnter,
    onLeave,
    onPin: (id) => {
      setMoving(false);
      setPinned(id);
    },
    dragging,
    onDragDoc: setDragging,
    onDropOn: (path) => {
      const id = dragging;
      setDragging(null);
      if (id) void moveDoc(id, path);
    },
    onDeleteFolder: async (path) => {
      const res = await fetch("/api/files/folders", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setNote(data.error ?? "Something went wrong.");
      else {
        setNote("Folder deleted.");
        router.refresh();
      }
    },
    onRename: async (path, to) => {
      await call("/api/files/rename-folder", { from: path, to }, `Renamed to ${to}.`);
    },
  };

  const deadlines = active?.details.filter((x) => x.kind === "deadline") ?? [];
  const isImage = active?.mime_type.startsWith("image/");

  return (
    <div className="explorer">
      <div className="tree" onMouseLeave={onLeave}>
        <input
          className="histlist-search tree-search"
          type="search"
          placeholder="Search your documents"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search your documents"
        />
        {searching && shown.length === 0 && <p className="muted tree-nomatch">No documents match that search.</p>}
        {searching && shown.length > 0 && <p className="muted tree-nomatch">{shown.length} document{shown.length === 1 ? "" : "s"} found</p>}
        <NewFolder docs={docs} made={made} ready={foldersReady} onCreate={(path) => call("/api/files/folders", { path }, `Created ${path.join(" › ")}.`)} />
        {note && <p className="auth-msg tree-note" role="status">{note}</p>}
        {sortedChildren(root).map((c) => (
          <Folder key={`${c.name}-${searching ? "s" : "t"}`} node={c} depth={0} path={[c.name]} h={handlers} openAll={searching} />
        ))}
      </div>

      <div className="box preview-pane" onMouseEnter={() => clearTimeout(timer.current)}>
        {!active && (
          <div className="preview-empty">
            <span className="box-label">PREVIEW</span>
          </div>
        )}
        {active && (
          <>
            <div className="preview-head">
              {active.folder_path && <span className="crumbs">{active.folder_path.join(" › ")}</span>}
              <strong>{splitName(active.display_name || active.title).name}</strong>
              <span className="muted">
                {active.document_type} · {new Date(active.created_at).toLocaleDateString()}
                {deadlines.length > 0 && ` · ${deadlines.length} deadline${deadlines.length > 1 ? "s" : ""}`}
              </span>
              {!moving && pinned === active.id && (
                <button type="button" className="link preview-move" onClick={() => setMoving(true)}>Move to…</button>
              )}
            </div>
            {moving && pinned === active.id && (
              <MovePanel
                doc={active}
                docs={docs}
                areas={areas}
                onCancel={() => setMoving(false)}
                onSave={async (path) => {
                  if (await moveDoc(active.id, path)) setMoving(false);
                }}
              />
            )}


            <div className="paper">
              {!active.url && <p className="muted">Can&apos;t load this file right now.</p>}
              {active.url && isImage && (
                // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
                <img src={active.url} alt={active.display_name || active.title} />
              )}
              {active.url && !isImage && <iframe src={active.url} title={active.display_name || active.title} />}
            </div>

            <div className="preview-foot">
              <Link href={`/documents/${active.id}`} className="btn">
                Open details →
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
