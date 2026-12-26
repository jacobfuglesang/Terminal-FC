import Link from "next/link";
import Ovingskort from "@/components/spill/opplaring/Kort";
import { Stjerner } from "@/components/spill/opplaring/Oppdrag";
import { Ord } from "@/components/spill/opplaring/Rik";
import { authed } from "@/lib/notes";
import { type Row, sdb } from "@/lib/spill/base";
import { EKSTRA, HOVED, PROVE, REKKER } from "@/lib/spill/opplaring/alle";
import { apent, antallOk, tilgang } from "@/lib/spill/opplaring/lager";
import { ORD } from "@/lib/spill/opplaring/ord";
import { type Kursoppdrag, ovingskort } from "@/lib/spill/opplaring/typer";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Opplæring" };

export default async function Opplaring() {
  if (!(await authed())) redirect("/login?neste=/spill/opplaring");
  const t = await tilgang(), q = await sdb();
  const harSesong = t.bestatt && ((await q`SELECT 1 FROM spill_konto`) as Row[]).length > 0;
  const hoved = [...HOVED, PROVE], ferdige = hoved.filter((o) => t.alle[o.id]?.ferdig).length, neste = hoved.find((o) => !t.alle[o.id]?.ferdig) ?? null;
  const igjen = hoved.filter((o) => !t.alle[o.id]?.ferdig).reduce((a, o) => a + (o.steg.length ? Math.ceil(o.min * (1 - antallOk(o, t.alle[o.id]?.svar ?? {}) / o.steg.length)) : o.min), 0);
  const startet = Object.keys(t.alle).length > 0, tid = igjen >= 60 ? `omtrent ${Math.floor(igjen / 60)} ${igjen < 120 ? "time" : "timer"}${igjen % 60 >= 10 ? ` og ${Math.round((igjen % 60) / 5) * 5} minutter` : ""}` : `omtrent ${Math.max(5, Math.round(igjen / 5) * 5)} minutter`;
  const k = ovingskort(HOVED, t.alle);
  const rad = (o: Kursoppdrag) => {
    const f = t.alle[o.id], apen = apent(t, o.id), ferdig = !!f?.ferdig, na = o.id === neste?.id, gjort = o.steg.length ? antallOk(o, f?.svar ?? {}) : 0;
    const inn = <><span className={`g-nr${ferdig ? " ok" : ""}`} aria-hidden="true">{ferdig ? "✓" : o.nr}</span><span className="g-otekst"><b>{o.tittel}</b><span>{o.laerer}</span></span>
      <em>{ferdig ? <Stjerner n={f!.stjerner} /> : !apen ? "Låst" : gjort ? `${gjort} av ${o.steg.length} steg` : `${o.min} min`}</em></>;
    return <li key={o.id} className={`${ferdig ? "ok" : ""}${na ? " na" : ""}${!apen ? " last" : ""}`}>{apen ? <Link href={`/spill/opplaring/${o.id}`} aria-current={na ? "step" : undefined}>{inn}</Link> : <div>{inn}</div>}</li>;
  };
  return (
    <div className="g-smal g-opplaring">
      {t.bestatt ? (
        <div className="g-tittel"><h1>Opplæring</h1><p>Du har bestått, og hele spillet er åpent. Her kan du ta oppdragene på nytt eller gå videre med de fire ekstra rekkene.</p>
          {!harSesong && <p><Link className="g-knapp stor" href="/spill">Start den første sesongen</Link></p>}</div>
      ) : (
        <div className="g-tittel"><h1>Lær å lage et kjøpskort</h1><p>Ni oppdrag lærer deg alt du trenger til kjøpskortet. Resten av spillet åpner når du har bestått.</p></div>
      )}
      {!t.bestatt && <section className="g-boks g-ostatus" aria-label="Fremdrift">
        <div className="g-ofremtall"><b>{ferdige} av 9 oppdrag</b><span>{startet ? `${tid} igjen` : `Tar ${tid} til sammen. Du kan ta pause når som helst`}</span></div>
        <span className="g-maler" role="img" aria-label={`${ferdige} av 9 oppdrag er ferdige`}><i style={{ width: `${(ferdige / 9) * 100}%` }} /></span>
        {neste && <Link className="g-knapp stor" href={`/spill/opplaring/${neste.id}`}>{!startet ? "Start oppdrag 1" : neste.id === PROVE.id ? "Gå til sluttprøven" : t.alle[neste.id] ? `Fortsett på oppdrag ${neste.nr}` : `Start oppdrag ${neste.nr}`}</Link>}
      </section>}
      <section><h2 className={t.bestatt ? "" : "g-skjult"}>Hovedkurset</h2><ol className="g-oliste">{hoved.map(rad)}</ol></section>
      <section className="g-orekker"><h2>Ekstra oppdragsrekker</h2><p className="g-hjelp">{t.bestatt ? "Frivillige. Hver rekke har tre oppdrag på omtrent åtte minutter, og gir oppdragspoeng i sesongen du fullfører den." : "De åpner når du har bestått sluttprøven, og er frivillige."}</p>
        {REKKER.map((r) => { const x = EKSTRA.filter((o) => o.rekke === r.id), f = x.filter((o) => t.alle[o.id]?.ferdig).length; return <details key={r.id} className="g-boks" open={t.bestatt && f > 0 && f < x.length}><summary>{r.navn} <small>{t.bestatt ? `${f} av ${x.length} fullført` : "Låst"}</small></summary><p className="g-hjelp">{r.om}</p><ol className="g-oliste">{x.map(rad)}</ol></details>; })}</section>
      {startet && <details className="g-boks"><summary>Øvingskortet for Fjellvik</summary><Ovingskort k={k} /></details>}
      <details className="g-boks"><summary>Ordliste ({Object.keys(ORD).length} ord)</summary><dl className="g-ordliste">{Object.entries(ORD).sort((a, b) => a[1].navn.localeCompare(b[1].navn, "nb")).map(([id, o]) => <div key={id}><dt>{o.navn}</dt><dd>{o.kort}{o.eks && <i> {o.eks}</i>}</dd></div>)}</dl></details>
      <p className="g-hjelp">Fjellvik, Nordvarde og de andre selskapene i oppdragene finnes ikke. Ord med prikket strek under, som <Ord id="roic" tekst="ROIC" />, kan du trykke på. Vil du lese mer, ligger hele teksten i <Link href="/kurs">Aksjeanalyse fra grunnen</Link>. Du trenger den ikke for å bestå.</p>
    </div>
  );
}
