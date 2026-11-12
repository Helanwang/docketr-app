"use client";

// The Files explorer: folder tree on the left, the paper itself on the right.
// Hover a document to preview it; click to pin it (so you can move the mouse onto the preview).
import Link from "next/link";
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

function newNode(name: string): Node {
  return { name, children: new Map(), docs: [] };
}

function buildTree(docs: TreeDoc[]): Node {
  const root = newNode("");
  for (const d of docs) {
    let node = root;
    for (const part of d.folder_path ?? ["Not filed yet"]) {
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
};

function Folder({ node, depth, h }: { node: Node; depth: number; h: Handlers }) {
  return (
    <details className="tree-folder" open={depth < 3}>
      <summary style={{ "--d": depth } as React.CSSProperties}>
        <span className="tree-name">{node.name}</span>
        <span className="tree-count">{count(node)}</span>
      </summary>
      <div className="tree-kids">
        {sortedChildren(node).map((c) => (
          <Folder key={c.name} node={c} depth={depth + 1} h={h} />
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
          >
            <span className="tree-docname">{d.display_name || d.title}</span>
          </button>
        ))}
      </div>
    </details>
  );
}

export function FilesExplorer({ docs }: { docs: TreeDoc[] }) {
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
  const root = buildTree(docs);
  const handlers: Handlers = { activeId, pinnedId: pinned, onEnter, onLeave, onPin: setPinned };

  const deadlines = active?.details.filter((x) => x.kind === "deadline") ?? [];
  const isImage = active?.mime_type.startsWith("image/");

  return (
    <div className="explorer">
      <div className="box tree" onMouseLeave={onLeave}>
        {sortedChildren(root).map((c) => (
          <Folder key={c.name} node={c} depth={0} h={handlers} />
        ))}
      </div>

      <div className="box preview-pane" onMouseEnter={() => clearTimeout(timer.current)}>
        {!active && (
          <div className="preview-empty">
            <span className="box-label">PREVIEW</span>
            <p>Hover over a document to see it here. Click it to keep it open.</p>
          </div>
        )}
        {active && (
          <>
            <div className="preview-head">
              {active.folder_path && <span className="crumbs">{active.folder_path.join(" › ")}</span>}
              <strong>{active.display_name || active.title}</strong>
              <span className="muted">
                {active.document_type} · {new Date(active.created_at).toLocaleDateString()}
                {deadlines.length > 0 && ` · ${deadlines.length} deadline${deadlines.length > 1 ? "s" : ""}`}
              </span>
            </div>

            <div className="paper">
              {!active.url && <p className="muted">Can&apos;t load this file right now.</p>}
              {active.url && isImage && (
                // eslint-disable-next-line @next/next/no-img-element -- the user's own private file
                <img src={active.url} alt={active.display_name || active.title} />
              )}
              {active.url && !isImage && <iframe src={active.url} title={active.display_name || active.title} />}
            </div>

            <div className="preview-foot">
              {deadlines.map((d, i) => (
                <span key={i} className="kind kind-deadline">
                  {d.label}: {d.value}
                </span>
              ))}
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
