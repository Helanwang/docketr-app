"use client";

// "Being filed": files sent to half-price batch reading. While any are waiting, this checks
// every 20 seconds; finished ones become documents and the page refreshes to show them.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Item = { id: string; file_name: string; status: "reading" | "failed"; error: string | null };

export function PendingUploads({ items }: { items: Item[] }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const reading = items.filter((i) => i.status === "reading").length;

  useEffect(() => {
    if (reading === 0) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      setChecking(true);
      try {
        const res = await fetch("/api/batch/check", { method: "POST" });
        const data = await res.json();
        if (res.ok && (data.filed > 0 || data.failed > 0)) router.refresh();
      } catch {
        /* try again next time */
      }
      setChecking(false);
    };
    tick();
    const timer = setInterval(tick, 20000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [reading, router]);

  if (items.length === 0) return null;

  return (
    <div className="box pending-box">
      <span className="box-label">
        BEING FILED ({reading}){checking ? " · CHECKING…" : ""}
      </span>
      {reading > 0 && (
        <p className="muted pending-note">
          Read at half price in the background. Usually done within a few minutes; they&apos;ll move to your documents below.
        </p>
      )}
      <ul className="pending-list">
        {items.map((i) => (
          <li key={i.id} className={i.status}>
            <span className={i.status === "reading" ? "blink" : "pending-x"} aria-hidden />
            <span className="pending-name">{i.file_name}</span>
            {i.status === "failed" && (
              <>
                <span className="pending-error">{i.error}</span>
                <button
                  type="button"
                  className="link"
                  onClick={async () => {
                    await fetch("/api/batch/dismiss", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ id: i.id }),
                    });
                    router.refresh();
                  }}
                >
                  Remove
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
