"use client";

// The upload manager wraps the whole app (see layout.tsx), so uploads keep going when you switch
// tabs, and their progress can be shown anywhere. The Documents page's upload box starts uploads
// here; a small progress box in the corner shows them on every other tab.
// (Reloading or closing the browser still stops an upload that's in progress.)
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { prepareFile } from "@/lib/image";

export const MAX_FILES = 10;
export const BATCH_FROM = 7; // this many files or more go to half-price batch reading (Helan, 2026-11-15)
export const PARALLEL = 3;

export type UploadItem = {
  name: string;
  status: "waiting" | "reading" | "done" | "failed";
  id?: string;
  error?: string;
};

type UploadState = {
  busy: boolean;
  items: UploadItem[];
  notice: string;
  error: string;
  start: (files: File[]) => void;
  clear: () => void;
};

const UploadContext = createContext<UploadState | null>(null);

export function useUploads() {
  const ctx = useContext(UploadContext);
  if (!ctx) throw new Error("useUploads must be used inside UploadProvider");
  return ctx;
}

async function uploadOne(file: File): Promise<string> {
  // iPhone HEIC -> JPEG, and big photos shrunk, before anything is uploaded.
  const ready = await prepareFile(file);
  const body = new FormData();
  body.append("file", ready);
  const res = await fetch("/api/extract", { method: "POST", body });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data.id as string;
}

export function UploadProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const where = useRef(pathname);
  where.current = pathname; // the page you're on right now, read when an upload finishes

  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const busyRef = useRef(false);

  const update = (i: number, patch: Partial<UploadItem>) =>
    setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const clear = useCallback(() => {
    if (busyRef.current) return;
    setItems([]);
    setNotice("");
    setError("");
  }, []);

  const start = useCallback(
    async (files: File[]) => {
      if (files.length === 0 || busyRef.current) return;
      setError("");
      setNotice("");
      if (files.length > MAX_FILES) {
        setItems([]);
        setError(`You can upload up to ${MAX_FILES} files at a time. You picked ${files.length}.`);
        return;
      }
      busyRef.current = true;
      setBusy(true);
      setItems(files.map((f) => ({ name: f.name, status: "waiting" })));
      const finish = () => {
        busyRef.current = false;
        setBusy(false);
        router.refresh(); // new documents show up on whatever page you're on
      };

      // One file: read it; if you're still on the Documents page, open it when it's ready.
      if (files.length === 1) {
        update(0, { status: "reading" });
        try {
          const id = await uploadOne(files[0]);
          update(0, { status: "done", id });
          busyRef.current = false;
          setBusy(false);
          if (where.current === "/") router.push(`/documents/${id}`);
          else router.refresh();
        } catch (e) {
          update(0, { status: "failed", error: e instanceof Error ? e.message : "Something went wrong." });
          finish();
        }
        return;
      }

      // A big stack (7+ files): half-price batch reading; the originals are saved right away and
      // the documents appear as they finish (usually within minutes, guaranteed within 24 hours).
      // If batch reading isn't set up yet, big stacks are read instantly below.
      if (files.length >= BATCH_FROM) {
        try {
          setItems(files.map((f) => ({ name: f.name, status: "reading" })));
          const body = new FormData();
          for (const f of files) body.append("file", await prepareFile(f));
          const res = await fetch("/api/extract-batch", { method: "POST", body });
          const data = await res.json();
          if (res.ok) {
            setItems([]);
            setNotice(
              `Sent ${data.waiting} documents to be filed at half price. They'll appear in Documents as they finish, usually within a few minutes.`,
            );
            finish();
            return;
          }
          if (!/aren't set up/.test(data.error ?? "")) throw new Error(data.error ?? "Something went wrong.");
        } catch (e) {
          setItems([]);
          setError(e instanceof Error ? e.message : "Something went wrong.");
          finish();
          return;
        }
      }

      // Up to 6 files (or batch not set up): read now, PARALLEL at a time.
      let next = 0;
      const worker = async () => {
        while (next < files.length) {
          const i = next++;
          update(i, { status: "reading" });
          try {
            const id = await uploadOne(files[i]);
            update(i, { status: "done", id });
            router.refresh();
          } catch (e) {
            update(i, { status: "failed", error: e instanceof Error ? e.message : "Something went wrong." });
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, files.length) }, worker));
      finish();
    },
    [router],
  );

  return (
    <UploadContext.Provider value={{ busy, items, notice, error, start, clear }}>
      {children}
    </UploadContext.Provider>
  );
}

// Compact upload status in the left sidebar (under the menu), on every tab. It never covers
// page content. Finished uploads clear themselves after a short while unless something failed.
export function SidebarUploads() {
  const { busy, items, notice, error, clear } = useUploads();
  const done = items.filter((i) => i.status === "done");
  const failed = items.filter((i) => i.status === "failed");
  const finished = done.length + failed.length;

  useEffect(() => {
    if (busy || items.length === 0 || failed.length > 0 || error) return;
    const t = setTimeout(clear, notice ? 20000 : 12000);
    return () => clearTimeout(t);
  }, [busy, items.length, failed.length, error, notice, clear]);

  if (busy) {
    return (
      <div className="side-upload" role="status" aria-live="polite">
        <span className="side-upload-line">
          <span className="blink" aria-hidden />
          {items.length === 1 ? "Reading 1 document…" : `Uploading ${Math.min(finished + 1, items.length)} of ${items.length}`}
        </span>
        <div className="side-upload-bar" aria-hidden>
          <div style={{ width: `${Math.max(8, (finished / Math.max(1, items.length)) * 100)}%` }} />
        </div>
      </div>
    );
  }
  if (items.length === 0 && !notice && !error) return null;

  const viewHref = done.length === 1 && done[0].id ? `/documents/${done[0].id}` : "/";
  return (
    <div className="side-upload" role="status" aria-live="polite">
      {done.length > 0 && (
        <Link href={viewHref} className="side-upload-line" onClick={() => failed.length === 0 && clear()}>
          <span className="dot-done" aria-hidden />
          {done.length === 1 ? "1 document filed" : `${done.length} documents filed`} · View
        </Link>
      )}
      {failed.length > 0 && (
        <Link href="/" className="side-upload-line is-failed">
          <span className="dot-failed" aria-hidden />
          {failed.length === 1 ? "1 couldn't be read" : `${failed.length} couldn't be read`} · Details
        </Link>
      )}
      {notice && (
        <Link href="/" className="side-upload-line">
          <span className="blink" aria-hidden />
          Filing in the background
        </Link>
      )}
      {error && <span className="side-upload-line is-failed">{error}</span>}
      {(failed.length > 0 || error) && (
        <button type="button" className="link side-upload-clear" onClick={clear}>
          Dismiss
        </button>
      )}
    </div>
  );
}
