"use client";

// The "Auto-organize" button in the corner of the Folders view (Documents tab). One click (and one confirmation)
// re-sorts every document into folders. Documents you filed yourself stay where you put them.
import { useState } from "react";
import { useRouter } from "next/navigation";

export function AutoOrganize({ count }: { count: number }) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "running">("idle");
  const [progress, setProgress] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function run() {
    setStep("running");
    setErr("");
    setMsg("");
    let offset = 0;
    let moved = 0;
    let failed = 0;
    let byHand = 0;
    try {
      for (;;) {
        const res = await fetch("/api/organize", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true, offset }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
        moved += data.organized;
        failed += data.failed;
        byHand = data.skippedByHand;
        setProgress(`Sorted ${Math.min(data.next, data.total)} of ${data.total}…`);
        if (data.finished) break;
        offset = data.next;
      }
      setMsg(
        `Done. ${moved} document${moved === 1 ? "" : "s"} moved to a better folder.` +
          (byHand ? ` ${byHand} you filed yourself stayed put.` : "") +
          (failed ? ` ${failed} couldn't be sorted, so try again.` : ""),
      );
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    }
    setStep("idle");
  }

  return (
    <div className="auto-org">
      {step === "idle" && (
        <button type="button" className="auto-org-btn" onClick={() => { setMsg(""); setErr(""); setStep("confirm"); }}>
          Auto-organize
        </button>
      )}
      {step === "confirm" && (
        <div className="auto-org-confirm">
          <span>
            Docketr will re-sort your {count} documents into folders. Ones you moved yourself stay where they are. It
            uses a little of your Claude credit (a few cents).
          </span>
          <span className="move-actions">
            <button type="button" className="primary" onClick={run}>Sort now</button>
            <button type="button" onClick={() => setStep("idle")}>Cancel</button>
          </span>
        </div>
      )}
      {step === "running" && <span className="muted">{progress || "Starting…"}</span>}
      {msg && <span className="auth-msg">{msg}</span>}
      {err && <span className="auth-msg err">{err}</span>}
    </div>
  );
}
