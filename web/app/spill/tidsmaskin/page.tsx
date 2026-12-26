import Link from "next/link";
import { nf } from "@/components/spill/vis";
import { brier } from "@/lib/spill/poeng";
import { liste, situasjoner } from "@/lib/spill/tidsmaskin";
import { sidetilstand } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tidsmaskin" };

export default async function Tidsmaskin() {
  const t = await sidetilstand(), l = await liste(new Set(t.tm.map((x) => x.id)));
  const svart = Object.fromEntries(t.tm.map((x) => [x.id, x])), navn = Object.fromEntries(situasjoner().map((s) => [s.id, s.navn]));
  const b = brier(t.tm.map((x) => ({ p: x.p, outcome: x.utfall })));
  return (
    <>
      <div className="g-tittel"><h1>Tidsmaskin</h1><p>Ekte situasjoner med tallene slik selskapene la dem fram. Navnet er skjult til du har svart. Her får du fasit med en gang, i stedet for om et år.</p></div>
      {l.length ? <ul className="g-kortliste">{l.map((s, i) => { const r = svart[s.id]; return <li key={s.id}><Link href={`/spill/tidsmaskin/${s.id}`}><small>Situasjon {i + 1} · {s.bransje}</small><b>{r ? navn[s.id] : s.alias}</b><span>{r ? `${nf(r.poeng, r.poeng % 1 ? 1 : 0)} av 10 poeng` : "Ikke besvart"}</span></Link></li>; })}</ul> : <p className="g-tom">Kursene til de historiske situasjonene er ikke hentet ennå. De kommer etter neste datakjøring.</p>}
      {t.tm.length > 0 && <p className="g-hjelp">Du har svart på {t.tm.length} av {l.length}. Brier-poenget ditt er {nf(b, 3)} (0 er perfekt, 0,25 er å si 50 % hver gang). Anslagene teller med i kalibreringen i <Link href="/spill/rapport">rapporten</Link>.</p>}
      <p className="g-hjelp">Tallene er skrevet av fra selskapenes egne rapporter fra den gangen, ikke fra databaser som er rettet i ettertid. Kursene er fra Yahoo og kan være litt justert for senere emisjoner og utskillelser. Utvalget har både vinnere og tapere, men så få situasjoner er for lite til å si noe om hvor god du er.</p>
    </>
  );
}
