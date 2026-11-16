"use client";

// Buttons on the Plan page: "Upgrade" (opens Stripe Checkout) and "Manage or cancel" (Stripe's portal).
import { useState } from "react";

export function PlanButton({ action, billing, label, compact }: { action: "checkout" | "portal"; billing?: "monthly" | "yearly"; label: string; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(action === "checkout" ? "/api/checkout" : "/api/billing-portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billing }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error(data.error ?? "Something went wrong.");
      window.location.href = data.url; // Stripe's own secure page
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <>
      <button className={compact ? "link" : "btn plan-btn"} onClick={go} disabled={busy}>
        {busy ? "Opening…" : label}
      </button>
      {error && <span className="plan-error">{error}</span>}
    </>
  );
}
