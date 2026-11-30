"use client";

// The Map tab as a full-screen whiteboard (Helan, 2026-11-27, like Heptabase): an endless canvas you
// pan and zoom, a small floating toolbar of icons, a drawer with your documents, text notes, and
// connections you draw and name yourself. Each document card is the real document (a picture of the
// file, its summary and key details). Docketr does not map for you.
// Demo version: the board is saved in this browser only (localStorage); a real version would save it
// to the database.
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DocThumb } from "./doc-thumb";
import { DocView } from "./doc-view";
import type { CardDetail } from "./pick";

export type MapDoc = {
  id: string;
  name: string;
  about: string;
  folder: string;
  mime: string;
  url: string | null; // private link to the real file
  details: CardDetail[];
  href?: string;
};
type Pos = { x: number; y: number };
type Edge = { a: string; b: string; label: string };
type View = { x: number; y: number; k: number };
export type Board = {
  ids: string[]; // documents and notes on the board
  pos: Record<string, Pos>;
  edges: Edge[];
  notes: Record<string, string>; // note id -> its text
  sizes?: Record<string, number>; // card id -> its width (the height follows), set with the corner grip
  view: View;
};

const CARD_W = 300; // the card is just the document, so it is big enough to read
const CARD_H = 400;
const NOTE_W = 210;
const NOTE_H = 132;
const MIN_K = 0.25;
const MAX_K = 4;
const FOCUS_K = 4; // the most a click zooms in
export const EMPTY_BOARD: Board = { ids: [], pos: {}, edges: [], notes: {}, sizes: {}, view: { x: 60, y: 60, k: 0.8 } };
const MIN_CARD_W = 150;
const MAX_CARD_W = 900;

const clampK = (k: number) => Math.max(MIN_K, Math.min(MAX_K, k));
const curve = (a: Pos, b: Pos) => {
  const dx = Math.abs(b.x - a.x) * 0.4 + 40;
  return `M${a.x} ${a.y} C${a.x + dx} ${a.y} ${b.x - dx} ${b.y} ${b.x} ${b.y}`;
};

type IconName = "select" | "doc" | "note" | "connect" | "trash" | "plus" | "minus" | "fit" | "clear" | "close" | "open" | "expand" | "grid" | "back";
const PATHS: Record<IconName, React.ReactNode> = {
  select: <path d="M5 3l14 7-6 2-2 6z" />,
  doc: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /><path d="M12.5 12v5M10 14.5h5" /></>,
  note: <><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5" /></>,
  connect: <><circle cx="6" cy="6" r="2.4" /><circle cx="18" cy="18" r="2.4" /><path d="M8 7.5c5 0 3 9 8 9" /></>,
  trash: <><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  clear: <><path d="M4 16l9-10 7 6-6 7H8z" /><path d="M9 19h11" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M15 5l-7 7 7 7" />,
  grid: <><rect x="4" y="4" width="7" height="7" /><rect x="13" y="4" width="7" height="7" /><rect x="4" y="13" width="7" height="7" /><rect x="13" y="13" width="7" height="7" /></>,
  expand: <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />,
  open: <><path d="M14 4h6v6" /><path d="M20 4l-9 9" /><path d="M18 14v6H4V6h6" /></>,
};
function Icon({ name }: { name: IconName }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}

export function DocMap({
  library,
  storageKey,
  empty,
  starter,
  noSidebar,
}: {
  library: MapDoc[];
  storageKey: string;
  empty?: string;
  starter?: Board;
  noSidebar?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [board, setBoard] = useState<Board>(starter ?? EMPTY_BOARD);
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState<"select" | "connect">("select");
  const [sel, setSel] = useState<string | null>(null); // selected card or note
  const [selEdge, setSelEdge] = useState<number | null>(null); // connection being named
  const [pending, setPending] = useState<string | null>(null); // first pick while connecting
  const [draft, setDraft] = useState<{ from: string; x: number; y: number } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [focus, setFocus] = useState<string | null>(null); // the card the camera flew to
  const [viewer, setViewer] = useState<string | null>(null); // the document open at full size
  const [multi, setMulti] = useState<string[]>([]); // cards picked with shift-click, to read together
  const [tiles, setTiles] = useState<string[] | null>(null); // documents open side by side
  const [smooth, setSmooth] = useState(false); // true while the camera glides
  const before = useRef<View | null>(null); // where the camera was before flying in
  const pan = useRef<{ ox: number; oy: number; vx: number; vy: number; moved: boolean } | null>(null);
  const drag = useRef<{ id: string; ox: number; oy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const byId = useMemo(() => new Map(library.map((n) => [n.id, n])), [library]);
  const isNote = (id: string) => id in board.notes;
  const size = (id: string) => {
    if (isNote(id)) return { w: NOTE_W, h: NOTE_H };
    const w = board.sizes?.[id] ?? CARD_W;
    return { w, h: (w * CARD_H) / CARD_W }; // the paper keeps its proportions
  };
  const name = (id: string) => (isNote(id) ? "the note" : (byId.get(id)?.name ?? ""));
  const view = board.view;

  // Load what this browser saved earlier.
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Partial<Board> | null;
      if (s && Array.isArray(s.ids)) {
        const notes = s.notes ?? {};
        const ids = s.ids.filter((id) => byId.has(id) || id in notes);
        setBoard({
          ids,
          pos: Object.fromEntries(Object.entries(s.pos ?? {}).filter(([id]) => ids.includes(id))),
          edges: (s.edges ?? []).filter((e) => ids.includes(e.a) && ids.includes(e.b)),
          notes: Object.fromEntries(Object.entries(notes).filter(([id]) => ids.includes(id))),
          sizes: Object.fromEntries(Object.entries(s.sizes ?? {}).filter(([id]) => ids.includes(id))),
          view: s.view && typeof s.view.k === "number" ? s.view : EMPTY_BOARD.view,
        });
      }
    } catch {}
    setLoaded(true);
  }, [storageKey, byId]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(board));
    } catch {}
  }, [board, loaded, storageKey]);

  // Scroll with two fingers to pan; pinch or hold Ctrl/Cmd and scroll to zoom around the pointer.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-scroll]")) return; // let the documents list scroll
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setBoard((b) => {
        const v = b.view;
        if (e.ctrlKey || e.metaKey) {
          const k = clampK(v.k * Math.exp(-e.deltaY * 0.01));
          return { ...b, view: { k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) } };
        }
        return { ...b, view: { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY } };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const toWorld = (cx: number, cy: number): Pos => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
  };
  const centre = (id: string): Pos => {
    const p = board.pos[id] ?? { x: 0, y: 0 };
    const s = size(id);
    return { x: p.x + s.w / 2, y: p.y + s.h / 2 };
  };
  const place = (w: number, h: number, near?: Pos): Pos => {
    const r = boxRef.current?.getBoundingClientRect();
    const c = near ?? toWorld((r?.left ?? 0) + (r?.width ?? 800) / 2, (r?.top ?? 0) + (r?.height ?? 600) / 2);
    let p = { x: c.x - w / 2, y: c.y - h / 2 };
    for (let i = 0; i < 14; i++) {
      if (!Object.entries(board.pos).some(([id, q]) => Math.abs(q.x - p.x) < size(id).w * 0.6 && Math.abs(q.y - p.y) < size(id).h * 0.6)) break;
      p = { x: p.x + 36, y: p.y + 36 };
    }
    return p;
  };

  function addDoc(id: string, at?: Pos) {
    if (board.ids.includes(id)) return;
    const p = place(CARD_W, CARD_H, at);
    setBoard((b) => ({ ...b, ids: [...b.ids, id], pos: { ...b.pos, [id]: p } }));
    setSel(id);
  }
  function addNote() {
    const id = `n-${Math.random().toString(36).slice(2, 9)}`;
    const p = place(NOTE_W, NOTE_H);
    setBoard((b) => ({ ...b, ids: [...b.ids, id], pos: { ...b.pos, [id]: p }, notes: { ...b.notes, [id]: "" } }));
    setSel(id);
  }
  function removeNode(id: string) {
    setBoard((b) => ({
      ...b,
      ids: b.ids.filter((x) => x !== id),
      pos: Object.fromEntries(Object.entries(b.pos).filter(([k]) => k !== id)),
      edges: b.edges.filter((e) => e.a !== id && e.b !== id),
      notes: Object.fromEntries(Object.entries(b.notes).filter(([k]) => k !== id)),
      sizes: Object.fromEntries(Object.entries(b.sizes ?? {}).filter(([k]) => k !== id)),
    }));
    setSel(null);
    setSelEdge(null);
    setMsg(isNote(id) ? "Note deleted." : `Took ${name(id)} off the board. The document itself is still in Docketr.`);
  }
  function connect(a: string, b: string) {
    if (a === b) return;
    if (board.edges.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) {
      setMsg("Those two are already connected.");
      return;
    }
    setSelEdge(board.edges.length);
    setBoard((s) => ({ ...s, edges: [...s.edges, { a, b, label: "" }] }));
    setMsg("Connected. Name the connection if you like.");
  }
  function fit() {
    const el = boxRef.current;
    if (!el || board.ids.length === 0) return setBoard((b) => ({ ...b, view: EMPTY_BOARD.view }));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of board.ids) {
      const p = board.pos[id];
      const s = size(id);
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + s.w); y1 = Math.max(y1, p.y + s.h);
    }
    const k = clampK(Math.min((el.clientWidth - 160) / (x1 - x0), (el.clientHeight - 220) / (y1 - y0), 1));
    setBoard((b) => ({ ...b, view: { k, x: (el.clientWidth - (x1 - x0) * k) / 2 - x0 * k, y: (el.clientHeight - (y1 - y0) * k) / 2 - y0 * k - 20 } }));
  }
  const zoomBy = (f: number) => {
    const el = boxRef.current;
    if (!el) return;
    const px = el.clientWidth / 2;
    const py = el.clientHeight / 2;
    setBoard((b) => {
      const v = b.view;
      const k = clampK(v.k * f);
      return { ...b, view: { k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) } };
    });
  };

  // The camera glides to a new view (the CSS transition runs only while `smooth` is on).
  function fly(v: View) {
    setSmooth(true);
    setBoard((b) => ({ ...b, view: v }));
    window.setTimeout(() => setSmooth(false), 800);
  }
  // Click a document: fly in and enlarge it; the cards linked to it stay lit, the rest fade back.
  function focusOn(id: string) {
    const el = boxRef.current;
    if (!el) return;
    if (!focus) before.current = view;
    const s = size(id);
    const c = centre(id);
    const k = Math.min(FOCUS_K, (el.clientHeight * 0.9) / s.h, (el.clientWidth * 0.9) / s.w); // the document fills the screen
    setFocus(id);
    setSel(id);
    fly({ k, x: el.clientWidth / 2 - c.x * k, y: el.clientHeight / 2 - c.y * k });
  }
  function unfocus() {
    if (!focus) return;
    setFocus(null);
    if (before.current) fly(before.current);
    before.current = null;
  }
  const neighbours = new Set(focus ? board.edges.filter((e) => e.a === focus || e.b === focus).flatMap((e) => [e.a, e.b]) : []);
  const lit = (id: string) => !focus || id === focus || neighbours.has(id);

  // Delete removes what is selected; Escape lets go of the tool.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea")) return;
      if (e.key === "Escape") {
        if (tiles) return;
        if (viewer) return setViewer(null);
        unfocus();
        setTool("select");
        setPending(null);
        setSel(null);
        setSelEdge(null);
      }
      if ((e.key === "Delete" || e.key === "Backspace") && sel) removeNode(sel);
      else if ((e.key === "Delete" || e.key === "Backspace") && selEdge !== null) {
        setBoard((b) => ({ ...b, edges: b.edges.filter((_, i) => i !== selEdge) }));
        setSelEdge(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Background: drag to pan.
  function boxDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("[data-node], [data-ui]")) return;
    boxRef.current!.setPointerCapture(e.pointerId);
    pan.current = { ox: e.clientX, oy: e.clientY, vx: view.x, vy: view.y, moved: false };
    setSel(null);
    setSelEdge(null);
    setPending(null);
    setMulti([]);
  }
  function boxMove(e: React.PointerEvent) {
    const p = pan.current;
    if (!p) return;
    if (Math.abs(e.clientX - p.ox) + Math.abs(e.clientY - p.oy) > 4) p.moved = true;
    setBoard((b) => ({ ...b, view: { ...b.view, x: p.vx + (e.clientX - p.ox), y: p.vy + (e.clientY - p.oy) } }));
  }
  // A card or note: select and move it, or (with the connect tool) pick it as an end of a connection.
  function nodeDown(e: React.PointerEvent, id: string) {
    if ((e.target as HTMLElement).closest("[data-nodrag]")) return;
    e.stopPropagation();
    setSelEdge(null);
    if ((e.shiftKey || e.metaKey) && !isNote(id) && tool === "select") {
      setMulti((m) => {
        const base = m.length === 0 && sel && !isNote(sel) ? [sel] : m;
        return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      });
      return;
    }
    setMulti([]);
    if (tool === "connect") {
      if (!pending) {
        setPending(id);
      } else {
        connect(pending, id);
        setPending(null);
        setTool("select");
      }
      return;
    }
    setSel(id);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = board.pos[id];
    drag.current = { id, ox: e.clientX, oy: e.clientY, sx: p.x, sy: p.y, moved: false };
  }
  // Let go of a card: a plain click (no drag) flies in to it.
  function nodeUp(id: string) {
    const d = drag.current;
    drag.current = null;
    if (d && d.id === id && !d.moved && tool === "select" && !draft) focusOn(id);
  }
  function nodeMove(e: React.PointerEvent, id: string) {
    const d = drag.current;
    if (!d || d.id !== id) return;
    if (Math.abs(e.clientX - d.ox) + Math.abs(e.clientY - d.oy) > 4) d.moved = true;
    if (!d.moved) return;
    const p = { x: d.sx + (e.clientX - d.ox) / view.k, y: d.sy + (e.clientY - d.oy) / view.k };
    setBoard((b) => ({ ...b, pos: { ...b.pos, [id]: p } }));
  }
  // The grip in a card's bottom-right corner: drag out to make the document bigger, in to make it smaller.
  function gripDown(e: React.PointerEvent, id: string) {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const start = { x: e.clientX, w: size(id).w };
    const move = (ev: PointerEvent) => {
      const w = Math.max(MIN_CARD_W, Math.min(MAX_CARD_W, start.w + (ev.clientX - start.x) / view.k));
      setBoard((b) => ({ ...b, sizes: { ...(b.sizes ?? {}), [id]: w } }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  // Pull a line out of the dot on a card's edge onto another card.
  function dotDown(e: React.PointerEvent, id: string) {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDraft({ from: id, ...toWorld(e.clientX, e.clientY) });
  }
  function dotMove(e: React.PointerEvent) {
    if (draft) setDraft({ ...draft, ...toWorld(e.clientX, e.clientY) });
  }
  function dotUp(e: React.PointerEvent) {
    if (!draft) return;
    const target = (document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-node]") as HTMLElement | null)?.dataset.node;
    const from = draft.from;
    setDraft(null);
    if (target && target !== from) connect(from, target);
  }

  function openTiles() {
    const ids = multi.length >= 2 ? multi : board.ids.filter((id) => !isNote(id));
    if (ids.length === 0) return setMsg("Add a document to the board first.");
    if (ids.length > 12) setMsg("Showing the first 12 documents.");
    setTiles(ids.slice(0, 12));
  }
  const shown = library.filter((n) => n.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const hint =
    multi.length > 0
      ? `${multi.length} selected. Click the side-by-side icon below to read them together.`
      : tool === "connect"
      ? pending
        ? `Now click what connects to ${name(pending)}.`
        : "Click a document or note, then another, to connect them."
      : msg;
  const edge = selEdge !== null ? board.edges[selEdge] : null;
  const mid = (e: Edge): Pos => {
    const a = centre(e.a);
    const b = centre(e.b);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const tools: { icon: IconName; label: string; on?: boolean; badge?: number; run: () => void }[] = [
    { icon: "select", label: "Select and move", on: tool === "select", run: () => { setTool("select"); setPending(null); } },
    { icon: "doc", label: "Add a document", on: drawer, run: () => setDrawer(!drawer) },
    { icon: "note", label: "Add a note", run: addNote },
    { icon: "connect", label: "Connect two cards", on: tool === "connect", run: () => { setTool(tool === "connect" ? "select" : "connect"); setPending(null); } },
    { icon: "grid", label: "Read documents side by side (shift-click cards to choose, or it shows everything on the board)", badge: multi.length > 1 ? multi.length : undefined, run: openTiles },
    { icon: "trash", label: "Delete selected (Delete key)", run: () => (sel ? removeNode(sel) : edge ? (setBoard((b) => ({ ...b, edges: b.edges.filter((_, i) => i !== selEdge) })), setSelEdge(null)) : setMsg("Click a card, note or connection first.")) },
    { icon: "clear", label: "Clear the board", run: () => { if (board.ids.length === 0 || confirm("Clear the whole board? The documents stay in Docketr.")) { setBoard((b) => ({ ...EMPTY_BOARD, view: b.view })); setSel(null); setSelEdge(null); setMsg("Board cleared."); } } },
  ];

  return (
    <div
      ref={boxRef}
      className={`mb${noSidebar ? " mb-nosidebar" : ""}${tool === "connect" ? " connecting" : ""}${smooth ? " smooth" : ""}${focus ? " focusing" : ""}`}
      onPointerDown={boxDown}
      onPointerMove={boxMove}
      onPointerUp={() => { const p = pan.current; pan.current = null; if (p && !p.moved) unfocus(); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain");
        if (byId.has(id)) {
          const c = toWorld(e.clientX, e.clientY);
          addDoc(id, c);
        }
      }}
    >
      {board.ids.length === 0 && (
        <div className="mb-empty">
          <strong>Your whiteboard is empty</strong>
          <span>Click the document icon below to add your documents, then connect the ones that belong together.</span>
        </div>
      )}

      <div className="mb-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
        <svg className="mb-lines" width="1" height="1" aria-hidden>
          {board.edges.map((e, i) => (
            <path key={`${e.a}-${e.b}`} d={curve(centre(e.a), centre(e.b))} className={`map-branch${selEdge === i ? " sel" : ""}${focus ? (e.a === focus || e.b === focus ? " flow" : " dim") : ""}`} />
          ))}
          {draft && board.pos[draft.from] && <path d={curve(centre(draft.from), draft)} className="map-branch draft" />}
        </svg>

        {board.edges.map((e, i) => {
          const m = mid(e);
          return (
            <button key={`l-${e.a}-${e.b}`} type="button" data-ui className={`map-chip${selEdge === i ? " sel" : ""}${e.label ? "" : " blank"}${focus && e.a !== focus && e.b !== focus ? " dim" : ""}`} style={{ left: m.x, top: m.y }} onClick={() => { setSelEdge(i); setSel(null); }}>
              {e.label || "＋ name it"}
            </button>
          );
        })}

        {board.ids.map((id) => {
          const p = board.pos[id];
          if (!p) return null;
          const isSel = sel === id;
          const common = {
            "data-node": id,
            onPointerDown: (e: React.PointerEvent) => nodeDown(e, id),
            onPointerMove: (e: React.PointerEvent) => nodeMove(e, id),
            onPointerUp: () => nodeUp(id),
            onDoubleClick: () => !isNote(id) && setViewer(id),
          };
          const tools2 = isSel && (
            <div className="mn-tools" data-nodrag>
              <button type="button" title="Connect to another card" aria-label="Connect to another card" onClick={() => { setTool("connect"); setPending(id); }}><Icon name="connect" /></button>
              {!isNote(id) && (
                <button type="button" title="Open bigger" aria-label="Open bigger" onClick={() => setViewer(id)}><Icon name="expand" /></button>
              )}
              {!isNote(id) && byId.get(id)?.href && (
                <Link href={byId.get(id)!.href!} title="Open the document" aria-label="Open the document"><Icon name="open" /></Link>
              )}
              <button type="button" title="Take off the board" aria-label="Take off the board" onClick={() => removeNode(id)}><Icon name="trash" /></button>
            </div>
          );
          if (isNote(id)) {
            return (
              <article key={id} {...common} className={`mn-note${isSel ? " sel" : ""}${pending === id ? " pend" : ""}${lit(id) ? "" : " faded"}`} style={{ left: p.x, top: p.y, width: NOTE_W, height: NOTE_H }}>
                {tools2}
                <div className="mn-note-bar" />
                <textarea
                  data-nodrag
                  value={board.notes[id]}
                  placeholder="Write a note…"
                  onChange={(e) => setBoard((b) => ({ ...b, notes: { ...b.notes, [id]: e.target.value } }))}
                  onFocus={() => setSel(id)}
                />
                <span data-nodrag className="mc-dot" title="Pull to connect" onPointerDown={(e) => dotDown(e, id)} onPointerMove={dotMove} onPointerUp={dotUp} />
              </article>
            );
          }
          const d = byId.get(id);
          if (!d) return null;
          return (
            <article key={id} {...common} title={d.name} className={`mc${isSel ? " sel" : ""}${focus === id ? " focus" : ""}${multi.includes(id) ? " multi" : ""}${pending === id ? " pend" : ""}${draft && draft.from !== id ? " target" : ""}${lit(id) ? "" : " faded"}`} style={{ left: p.x, top: p.y, width: size(id).w, height: size(id).h }}>
              {tools2}
              {focus === id && !smooth && d.url ? (
                // Flown in and settled: the card becomes the real document, which you can scroll.
                <div className="mc-live" data-nodrag data-scroll>
                  <DocView url={d.url} mime={d.mime} name={d.name} />
                </div>
              ) : (
                <DocThumb url={d.url} mime={d.mime} />
              )}
              <span data-nodrag className="mc-grip" title="Drag to resize" onPointerDown={(e) => gripDown(e, id)} />
              <span data-nodrag className="mc-dot" title="Pull to connect" onPointerDown={(e) => dotDown(e, id)} onPointerMove={dotMove} onPointerUp={dotUp} />
            </article>
          );
        })}

        {edge && selEdge !== null && board.pos[edge.a] && board.pos[edge.b] && (
          <div className="map-edit" data-ui style={{ left: mid(edge).x, top: mid(edge).y + 22 }}>
            <input
              autoFocus
              type="text"
              maxLength={60}
              placeholder="Name it, like: same landlord"
              value={edge.label}
              onChange={(e) => setBoard((b) => ({ ...b, edges: b.edges.map((x, i) => (i === selEdge ? { ...x, label: e.target.value } : x)) }))}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") setSelEdge(null); }}
            />
            <button type="button" onClick={() => setSelEdge(null)}>Done</button>
            <button type="button" onClick={() => { setBoard((b) => ({ ...b, edges: b.edges.filter((_, i) => i !== selEdge) })); setSelEdge(null); }}>Remove</button>
          </div>
        )}
      </div>

      {hint && <div className="mb-hint" data-ui>{hint}</div>}

      {drawer && (
        <aside className="mb-drawer" data-ui aria-label="Your documents">
          <div className="mb-drawer-head">
            <strong>Your documents ({library.length})</strong>
            <button type="button" aria-label="Close" title="Close" onClick={() => setDrawer(false)}><Icon name="close" /></button>
          </div>
          <input className="map-search" type="search" placeholder="Search documents" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <div className="mb-list" data-scroll>
            {shown.length === 0 && <p className="muted map-none">{empty ?? "No documents match."}</p>}
            {shown.map((n) => {
              const on = board.ids.includes(n.id);
              return (
                <button key={n.id} type="button" className={`map-li rich${on ? " on" : ""}`} draggable={!on} onDragStart={(e) => e.dataTransfer.setData("text/plain", n.id)} onClick={() => addDoc(n.id)} disabled={on}>
                  <span className="map-li-name">{n.name}</span>
                  <span className="map-li-sub">{n.folder}</span>
                  {n.about && <span className="map-li-about">{n.about}</span>}
                  <b>{on ? "On board" : "+ Add"}</b>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {tiles && (
        <TileView
          docs={tiles.map((id) => byId.get(id)).filter((d): d is MapDoc => !!d)}
          onClose={() => setTiles(null)}
        />
      )}

      {viewer && byId.get(viewer) && (() => {
        const d = byId.get(viewer)!;
        return (
          <div className="mb-viewer" data-ui onPointerDown={(e) => e.stopPropagation()}>
            <div className="mb-viewer-doc">
              {d.url ? <DocView url={d.url} mime={d.mime} name={d.name} /> : <p className="muted">No preview for this file.</p>}
            </div>
            <aside className="mb-viewer-side">
              <button type="button" className="mb-viewer-x" aria-label="Close" title="Close (Esc)" onClick={() => setViewer(null)}><Icon name="close" /></button>
              <h2>{d.name}</h2>
              <span className="muted">{d.folder}</span>
              {d.about && <p>{d.about}</p>}
              {d.details.map((x) => (
                <div key={x.label + x.value} className="mb-viewer-row"><i>{x.label}</i><b>{x.value}</b></div>
              ))}
              {d.href && <Link href={d.href} className="map-btn">Open the document page ↗</Link>}
            </aside>
          </div>
        );
      })()}

      <div className="mb-toolbar" data-ui role="toolbar" aria-label="Whiteboard tools">
        {tools.map((t) => (
          <button key={t.label} type="button" className={t.on ? "on" : ""} title={t.label} aria-label={t.label} onClick={t.run}>
            <Icon name={t.icon} />
            {t.badge ? <em className="mb-badge">{t.badge}</em> : null}
          </button>
        ))}
      </div>
      <div className="mb-zoom" data-ui>
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)}><Icon name="minus" /></button>
        <span>{Math.round(view.k * 100)}%</span>
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.2)}><Icon name="plus" /></button>
        <button type="button" title="Fit everything on screen" aria-label="Fit everything on screen" onClick={fit}><Icon name="fit" /></button>
      </div>
    </div>
  );
}

// Several documents open at once, full screen (Helan, 2026-11-27: resizing rows and columns was too
// complicated). Two simple layouts and nothing to resize by hand:
//  - Grid: everything in an equal grid.
//  - Spotlight: click a document and it fills the screen on its own; "All documents" or Esc goes back.
const GUT = 10; // the width of the divider, in px

function TileView({ docs, onClose }: { docs: MapDoc[]; onClose: () => void }) {
  const [big, setBig] = useState<string | null>(null); // the spotlighted document
  const [dragging, setDragging] = useState(false);
  // The order they sit in; drag the small handle on a document onto another to swap places.
  const [order, setOrder] = useState<string[]>(() => docs.map((d) => d.id));
  const [over, setOver] = useState<string | null>(null);
  // Taking a document out of this view is deliberate, not a button to hit by accident: right-click it and choose
  // "Remove from this view", or hover it and press Delete. An Undo message follows. The document itself is never deleted.
  const [hidden, setHidden] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null); // the id just removed, offered back with Undo
  const hoverId = useRef<string | null>(null);
  const [dragged, setDragged] = useState<{ id: string; dx: number; dy: number } | null>(null); // a document being carried
  const justDragged = useRef(false); // so letting go of a drag isn't also a click that zooms
  const swapFrom = useRef<Map<string, DOMRect> | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  // Each document in the grid can be resized on its own (Helan, 2026-11-27); the others just flow around it.
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  useEffect(() => {
    setOrder((o) => [...o.filter((id) => docs.some((d) => d.id === id)), ...docs.map((d) => d.id).filter((id) => !o.includes(id))]);
  }, [docs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = new Map(docs.map((d) => [d.id, d]));
  const ordered = order.filter((id) => byId.has(id) && !hidden.includes(id)).map((id) => byId.get(id)!);
  const spot = big && byId.has(big) ? byId.get(big)! : null;
  const n = ordered.length;
  const cols = n <= 1 ? 1 : n === 2 ? 2 : n === 3 ? 3 : n === 4 ? 2 : n <= 6 ? 3 : 4;
  const rows = Math.ceil(n / cols);

  // Zoom a document in (or back): remember where it was, then glide from there to where it ends up
  // (a FLIP animation), so it looks like the camera flying in.
  const flip = useRef<{ id: string; rect: DOMRect } | null>(null);
  function zoom(next: string | null) {
    const id = next ?? big;
    const el = id ? (gridRef.current?.querySelector(`[data-id="${id}"]`) as HTMLElement | null) : null;
    if (id && el) flip.current = { id, rect: el.getBoundingClientRect() };
    setBig(next);
  }
  useLayoutEffect(() => {
    const f = flip.current;
    flip.current = null;
    if (!f) return;
    const el = gridRef.current?.querySelector(`[data-id="${f.id}"]`) as HTMLElement | null;
    if (!el) return;
    const last = el.getBoundingClientRect();
    if (!last.width || !last.height) return;
    el.style.zIndex = "6";
    const anim = el.animate(
      [
        { transformOrigin: "0 0", transform: `translate(${f.rect.left - last.left}px, ${f.rect.top - last.top}px) scale(${f.rect.width / last.width}, ${f.rect.height / last.height})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: 520, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" },
    );
    anim.onfinish = anim.oncancel = () => { el.style.zIndex = ""; };
  }, [big]);

  useLayoutEffect(() => {
    const from = swapFrom.current;
    swapFrom.current = null;
    if (!from) return;
    gridRef.current?.querySelectorAll<HTMLElement>(".tv-pane").forEach((el) => {
      const was = from.get(el.dataset.id ?? "");
      if (!was) return;
      const now = el.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (!dx && !dy) return;
      el.style.zIndex = "6";
      const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" });
      a.onfinish = a.oncancel = () => { el.style.zIndex = ""; };
    });
  }, [order]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (big) zoom(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [big, onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  // The grip in a document's bottom-right corner: drag to make just that document bigger or smaller.
  function gripDown(e: React.PointerEvent, id: string) {
    e.preventDefault();
    e.stopPropagation();
    const el = gridRef.current?.querySelector(`[data-id="${id}"]`) as HTMLElement | null;
    const box = gridRef.current?.getBoundingClientRect();
    if (!el || !box) return;
    const r = el.getBoundingClientRect();
    const x0 = e.clientX;
    const y0 = e.clientY;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      const w = Math.max(180, Math.min(box.width, r.width + ev.clientX - x0));
      const h = Math.max(140, Math.min(box.height * 2.5, r.height + ev.clientY - y0));
      setSizes((z) => ({ ...z, [id]: { w, h } }));
    };
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function removeDoc(id: string) {
    setMenu(null);
    if (ordered.length <= 1) return onClose();
    if (big === id) setBig(null);
    setHidden((h) => [...h, id]);
    setToast(id);
  }
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.(".tv-menu")) setMenu(null); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && hoverId.current && !(e.target as HTMLElement).closest?.("input, textarea")) {
        e.preventDefault();
        removeDoc(hoverId.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Drag a document (grab it anywhere) onto another to swap their places. A plain click still zooms in.
  function startCarry(e: React.PointerEvent, id: string) {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let active = false;
    let target: string | null = null;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!active && Math.hypot(dx, dy) < 8) return;
      active = true;
      setDragged({ id, dx, dy });
      const under = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest(".tv-pane") as HTMLElement | null;
      target = under && under.dataset.id !== id ? (under.dataset.id ?? null) : null;
      setOver(target);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!active) return;
      justDragged.current = true;
      window.setTimeout(() => (justDragged.current = false), 0);
      const rects = new Map<string, DOMRect>();
      gridRef.current?.querySelectorAll<HTMLElement>(".tv-pane").forEach((el) => rects.set(el.dataset.id ?? "", el.getBoundingClientRect()));
      setDragged(null);
      setOver(null);
      if (!target) return;
      swapFrom.current = rects;
      setOrder((o) => {
        const a = o.indexOf(id);
        const b = o.indexOf(target!);
        if (a < 0 || b < 0) return o;
        const next = [...o];
        [next[a], next[b]] = [next[b], next[a]];
        return next;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function pane(d: MapDoc, role: "grid" | "main" | "side") {
    return (
      <section
        key={d.id}
        data-id={d.id}
        className={`tv-pane ${role}${over === d.id ? " over" : ""}`}
        title={d.name}
        onContextMenu={(e) => { e.preventDefault(); setMenu({ id: d.id, x: e.clientX, y: e.clientY }); }}
        onPointerEnter={() => (hoverId.current = d.id)}
        onPointerLeave={() => { if (hoverId.current === d.id) hoverId.current = null; }}
        style={role === "grid" || dragged?.id === d.id ? { ...(role === "grid" ? { width: sizes[d.id] ? sizes[d.id].w : `calc((100% - ${(cols - 1) * GUT}px) / ${cols})`, height: sizes[d.id] ? sizes[d.id].h : `calc((100% - ${(rows - 1) * GUT}px) / ${rows})` } : {}), ...(dragged?.id === d.id ? { transform: `translate(${dragged.dx}px, ${dragged.dy}px)`, zIndex: 7, pointerEvents: "none" as const, opacity: 0.93, boxShadow: "0 14px 44px rgba(11, 11, 11, 0.28)" } : {}) } : undefined}
        onDragOver={(e) => { if (e.dataTransfer.types.includes("text/tile")) { e.preventDefault(); setOver(d.id); } }}
        onDragLeave={() => setOver((o) => (o === d.id ? null : o))}
        onDrop={(e) => {
          e.preventDefault();
          setOver(null);
          const from = e.dataTransfer.getData("text/tile");
          if (!from || from === d.id) return;
          setOrder((o) => {
            const a = o.indexOf(from);
            const b = o.indexOf(d.id);
            if (a < 0 || b < 0) return o;
            const next = [...o];
            [next[a], next[b]] = [next[b], next[a]];
            return next;
          });
        }}
      >
        <div className="tv-ctl">
          {role === "main" ? (
            <button type="button" title="Back to all (Esc)" aria-label="Back to all" onClick={() => zoom(null)}><Icon name="back" /></button>
          ) : (
            <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(d.id)}><Icon name="expand" /></button>
          )}
          {d.href && <Link href={d.href} title="Open the document page" aria-label="Open the document page"><Icon name="open" /></Link>}
        </div>
        <div className={`tv-body${role === "main" ? "" : " zoomable"}`} onPointerDown={(e) => { if (role !== "main") startCarry(e, d.id); }} onClick={() => { if (role !== "main" && !justDragged.current) zoom(d.id); }}>
          {d.url ? <DocView url={d.url} mime={d.mime} name={d.name} /> : <p className="muted">No preview for this file.</p>}
        </div>
        {role === "grid" && (
          <span
            className="tv-grip"
            title="Drag to resize this document. Double-click to reset."
            onPointerDown={(e) => gripDown(e, d.id)}
            onDoubleClick={() => setSizes((z) => { const n = { ...z }; delete n[d.id]; return n; })}
          />
        )}
      </section>
    );
  }

  // Immersive: a full-screen layer over everything, so the menu, the logo and any top bar are out of the way.
  // The close button hides in the top-left corner until you hover there.
  return createPortal(
    <div className="tv" data-ui onPointerDown={(e) => e.stopPropagation()}>
      <div className="tv-hot" aria-label="Reader controls">
        <button type="button" className="mb-viewer-x tv-x" aria-label="Close" title="Close (Esc)" onClick={onClose}><Icon name="close" /></button>
        {!spot && Object.keys(sizes).length > 0 && <button type="button" className="map-btn tv-reset" onClick={() => setSizes({})}>Reset sizes</button>}
      </div>
      {menu && (
        <div className="tv-menu" style={{ left: menu.x, top: menu.y }}>
          <button type="button" onClick={() => removeDoc(menu.id)}>Remove from this view</button>
        </div>
      )}
      {toast && (
        <div className="tv-toast" role="status">
          Removed from this view
          <button type="button" onClick={() => { setHidden((h) => h.filter((x) => x !== toast)); setToast(null); }}>Undo</button>
        </div>
      )}
      {spot && (
        <button type="button" className="tv-back" onClick={() => zoom(null)} title="Back to the original layout (Esc)">
          <Icon name="back" /> All documents <kbd>Esc</kbd>
        </button>
      )}
      {spot ? (
        <div ref={gridRef} className="tv-spot">
          <div className="tv-main" style={{ flex: "1 1 0" }}>{pane(spot, "main")}</div>
        </div>
      ) : (
        <div ref={gridRef} className={`tv-flow${dragging ? " dragging" : ""}`}>
          {ordered.map((d) => pane(d, "grid"))}
        </div>
      )}
    </div>,
    document.body,
  );
}
