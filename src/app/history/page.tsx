// History now lives on the left side of the Ask tab. Old links and bookmarks land there.
import { redirect } from "next/navigation";

export default function HistoryPage() {
  redirect("/ask");
}
