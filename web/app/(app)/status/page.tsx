import { redirect } from "next/navigation";

// Systemstatus er slått sammen med Datakilder
export default function StatusPage() {
  redirect("/datakilder");
}
