// Shared links now live in Settings. Old links and bookmarks to /shared land there.
import { redirect } from "next/navigation";

export default function SharedPage() {
  redirect("/settings#shared");
}
