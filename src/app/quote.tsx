"use client";

// A source quote. Long ones are trimmed with a "show more" link.
import { useState } from "react";

const LIMIT = 200;

export function Quote({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const clean = text.replace(/\s+/g, " ").trim();
  const long = clean.length > LIMIT;
  return (
    <>
      “{long && !open ? clean.slice(0, LIMIT).trimEnd() + "…" : clean}”
      {long && (
        <>
          {" "}
          <button type="button" className="link" onClick={() => setOpen(!open)}>
            {open ? "show less" : "show more"}
          </button>
        </>
      )}
    </>
  );
}
