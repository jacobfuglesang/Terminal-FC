import Oversikt from "@/components/Oversikt";
import Skjerm from "@/components/term/Skjerm";
import { getUtseende } from "@/lib/term/oppsett";

export const dynamic = "force-dynamic";

// Panelene i det nye utseendet, eller forsiden slik den var i det gamle
export default async function Forside({ searchParams }: { searchParams: Promise<{ kart?: string }> }) {
  if ((await getUtseende()) === "ny") return <Skjerm />;
  return <Oversikt kart={(await searchParams).kart} sti="/" />;
}
