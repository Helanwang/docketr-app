// The old Account page now lives inside Settings.
import { redirect } from "next/navigation";

export default function AccountPage() {
  redirect("/settings");
}
