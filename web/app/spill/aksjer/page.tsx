import Link from "next/link";
import AksjeListe, { type Rad } from "@/components/spill/AksjeListe";
import { bransjeNavn, sektorNavn } from "@/components/spill/vis";
import { grunnlag } from "@/lib/spill/selskap";
import { kvalitet, magisk, telling } from "@/lib/spill/kvalitet";
import { erSyklisk, nokkeltall, varseltegn } from "@/lib/spill/tall";
import { sidetilstand } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Aksjer" };

export default async function Aksjer() {
  const t = await sidetilstand("prove");
  const akt = Object.values(t.aksjer).filter((a) => a.active);
  const { g } = await grunnlag(akt.map((a) => a.symbol));
  const rang = magisk(Object.values(g));
  const rader: Rad[] = akt.filter((a) => g[a.symbol]).map((a) => {
    const x = g[a.symbol], n = Object.fromEntries(nokkeltall(x).map((y) => [y.id, y.v]));
    const k = t.kort.find((y) => y.symbol === a.symbol), kv = telling(kvalitet(x));
    return { symbol: a.symbol, navn: a.name, bransje: bransjeNavn(a.industry), sektor: sektorNavn(a.sector), tier: a.tier, laast: a.tier > 1 && t.niva < 2, eier: t.konto.positions.some((p) => p.symbol === a.symbol),
      kort: k ? (k.status === "utkast" ? "utkast til kort" : `kort med ${k.siste} av 10`) : null, mcap: n.mcap ?? a.mcap, pe: n.pe ?? null, pb: n.pb ?? null, roic: n.roic ?? n.roe ?? null, fcfy: n.fcfy ?? null, dy: n.dy ?? null, omsv: n.omsv ?? null, ngebitda: n.ngebitda ?? null, varsler: varseltegn(x).filter((v) => v.status === "se").length,
      kval: kv.av >= 5 ? (kv.ok / kv.av) * 100 : null, kvalTekst: kv.av >= 5 ? `${kv.ok} av ${kv.av}` : "–", rang: rang[a.symbol]?.rang ?? null, lynch: n.pe != null && n.pe < 25 && (n.epsc ?? 0) > 15 && n.mcap != null && n.mcap < 50e9, syk: erSyklisk(x) };
  });
  const apne = rader.filter((r) => !r.laast).length;
  return (
    <>
      <div className="g-tittel"><h1>Aksjer</h1><p>{t.niva < 2 ? `Du kan handle ${apne} av de mest omsatte aksjene på Oslo Børs. Olje, shipping, laks og andre sykliske bransjer er holdt utenfor. Resten låses opp på nivå 2, men du kan lese om dem nå.` : `Alle ${rader.length} aksjene er åpne for deg.`}</p></div>
      {t.prove && <p className="g-boks">Velg et selskap du kan forklare med vanlige ord, og trykk på navnet. På selskapssiden finner du knappen «Lag kjøpskort». <Link href="/spill/opplaring/m9">Om sluttprøven</Link></p>}
      {rader.length ? <AksjeListe rader={rader} /> : <p className="g-tom">Aksjelisten er ikke hentet ennå. Den kommer etter neste datakjøring.</p>}
    </>
  );
}
