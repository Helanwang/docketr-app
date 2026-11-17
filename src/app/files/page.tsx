// The old Files tab is now the Folders view of the Documents tab. Old links land there.
import { redirect } from "next/navigation";

export default function FilesPage() {
  redirect("/?view=folders");
}
