import Kap from "@/components/spill/Kap";
import { dato } from "@/components/spill/vis";
import { OPPDRAG } from "@/lib/spill/oppdrag";
import { sidetilstand } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Oppdrag" };

export default async function Oppdrag() {
  const t = await sidetilstand(), g = Object.fromEntries(t.oppdrag.map((o) => [o.id, o]));
  return (
    <>
      <div className="g-tittel"><h1>Oppdrag</h1><p>Hvert oppdrag gir 3 poeng i sesongen du fullfører det, uansett hvordan kursen går. Ingen av dem krever at du handler mer. De sjekkes automatisk.</p></div>
      <ul className="g-oppdrag">{OPPDRAG.map((o) => <li key={o.id} className={`g-boks${g[o.id] ? " ok" : ""}`}><h2>{o.tittel}</h2><p>{o.tekst}</p><p className="g-hjelp">{g[o.id] ? `Fullført ${dato(g[o.id].done, true)}${g[o.id].detalj ? ` med ${t.aksjer[g[o.id].detalj!]?.name ?? g[o.id].detalj}` : ""}` : "Ikke fullført"}</p><p><Kap id={o.kap} /></p></li>)}</ul>
      <section className="g-boks"><h2>Nivåer</h2><p className="g-hjelp">Nivåene låses opp av kurset og av kort du har fått fasit på, ikke av hvor mye du tjener.</p>
        {t.nivaer.map((n) => <div key={n.n} className="g-niva"><h3>{n.n} · {n.navn}{n.n === t.niva ? " (du er her)" : ""}</h3><p>{n.gir}.{!n.bygget && " Planlagt, men ikke bygget ennå."}</p>{n.krav.length > 0 && <ul className="g-krav">{n.krav.map((k) => <li key={k.tekst} className={k.ok ? "ok" : ""}>{k.tekst}<span className="m">{k.na}</span></li>)}</ul>}</div>)}</section>
    </>
  );
}
