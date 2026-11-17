// The "List | Folders" switch on the Documents tab. Folders used to be its own Files tab.
import Link from "next/link";

export function ViewSwitch({ view }: { view: "list" | "folders" }) {
  return (
    <div className="view-switch" role="tablist" aria-label="Show documents as">
      <Link href="/" role="tab" aria-selected={view === "list"} className={view === "list" ? "on" : ""}>
        List
      </Link>
      <Link href="/?view=folders" role="tab" aria-selected={view === "folders"} className={view === "folders" ? "on" : ""}>
        Folders
      </Link>
    </div>
  );
}
