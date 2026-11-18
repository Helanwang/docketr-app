"use client";

// Hide or show the preview panel on wide screens (Helan, 2026-11-18). The choice is remembered
// on this device, so a hidden preview stays hidden on every document until shown again.
import { useEffect } from "react";

const KEY = "docketr-preview";

function apply(hidden: boolean) {
  if (hidden) document.documentElement.dataset.docPreview = "hidden";
  else delete document.documentElement.dataset.docPreview;
}

function set(hidden: boolean) {
  apply(hidden);
  try {
    localStorage.setItem(KEY, hidden ? "hidden" : "shown");
  } catch {
    /* private window: works for this page only */
  }
}

export function PreviewToggle({ show }: { show?: boolean }) {
  useEffect(() => {
    try {
      apply(localStorage.getItem(KEY) === "hidden");
    } catch {
      /* no storage: preview stays shown */
    }
  }, []);
  return show ? (
    <button type="button" className="link doc-preview-show" onClick={() => set(false)}>
      Show preview
    </button>
  ) : (
    <button type="button" className="doc-side-hide" onClick={() => set(true)}>
      Hide
    </button>
  );
}
