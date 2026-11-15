"use client";

// "Turn off" for one share link: it stops working right away.
import { useState } from "react";
import { useRouter } from "next/navigation";

export function TurnOff({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="share-turnoff">
      <button
        type="button"
        className="link"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          const res = await fetch(`/api/share/${id}`, { method: "POST" });
          if (res.ok) router.refresh();
          else {
            setError("Couldn't turn it off. Try again.");
            setBusy(false);
          }
        }}
      >
        {busy ? "Turning off…" : "Turn off link"}
      </button>
      {error && <span className="share-error"> {error}</span>}
    </div>
  );
}
