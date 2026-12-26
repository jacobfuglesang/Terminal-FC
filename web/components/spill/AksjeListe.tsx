"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Kap from "./Kap";
import { nf, prosent } from "./vis";

export type Rad = { symbol: string; navn: string; bransje: string; sektor: string; tier: number; laast: boolean; eier: boolean; kort: string | null; mcap: number | null; pe: number | null; pb: number | null; roic: number | null; fcfy: number | null; dy: number | null; omsv: number | null; ngebitda: number | null; varsler: number; kval: number | null; kvalTekst: string; rang: number | null; lynch: boolean; syk: boolean };
const FILTER = {
  "": null,
  kvalitet: { navn: "Oppfyller to av tre krav til kvalitet", tekst: "Gode tall på lønnsomhet, kontantstrøm, vekst og gjeld. Kravene er like for alle selskaper. Filteret sier ikke noe om prisen.", kap: "28", f: (r: Rad) => (r.kval ?? 0) >= 66.6 },
  magisk: { navn: "De 30 øverste i den magiske formelen", tekst: "Billige selskaper med høy avkastning på kapitalen akkurat nå. Mange er billige fordi markedet venter lavere resultat.", kap: "32", f: (r: Rad) => r.rang !== null && r.rang <= 30 },
  lynch: { navn: "Små og raske voksere etter Lynch", tekst: "P/E under 25, vekst i resultat per aksje over 15 % og verdi under 50 milliarder. Sjekk om veksten kommer fra et svakt år.", kap: "32", f: (r: Rad) => r.lynch },
} as const;
const KOL: { id: keyof Rad; navn: string; f: (r: Rad) => string }[] = [
  { id: "mcap", navn: "Verdi, mrd.", f: (r) => (r.mcap === null ? "–" : nf(r.mcap / 1e9, r.mcap < 1e10 ? 1 : 0)) },
  { id: "pe", navn: "P/E", f: (r) => (r.pe !== null && r.pe > 200 ? "over 200" : nf(r.pe, 1)) },
  { id: "pb", navn: "P/B", f: (r) => nf(r.pb, 1) },
  { id: "roic", navn: "ROIC/ROE", f: (r) => prosent(r.roic) },
  { id: "omsv", navn: "Vekst", f: (r) => prosent(r.omsv) },
  { id: "fcfy", navn: "FCF-avk.", f: (r) => prosent(r.fcfy) },
  { id: "ngebitda", navn: "Gjeld/EBITDA", f: (r) => nf(r.ngebitda, 1) },
  { id: "dy", navn: "Utbytte", f: (r) => prosent(r.dy) },
  { id: "kval", navn: "Kvalitet", f: (r) => r.kvalTekst },
  { id: "rang", navn: "Magisk plass", f: (r) => (r.rang === null ? "–" : String(r.rang)) },
  { id: "varsler", navn: "Varseltegn", f: (r) => String(r.varsler) },
];

/** Liste over aksjene i spillet. Sortering er et filter, ikke en rangering av hva som er godt. */
export default function AksjeListe({ rader }: { rader: Rad[] }) {
  const [filter, setFilter] = useState<keyof typeof FILTER>("");
  const fi = FILTER[filter];
  const [sok, setSok] = useState(""), [sektor, setSektor] = useState(""), [sort, setSort] = useState<{ k: keyof Rad; ned: boolean }>({ k: "mcap", ned: true }), [alle, setAlle] = useState(!rader.some((r) => r.laast)), [syk, setSyk] = useState(false);
  const sektorer = useMemo(() => [...new Set(rader.filter((r) => syk || !r.syk || r.eier).map((r) => r.sektor))].sort((a, b) => a.localeCompare(b, "nb")), [rader, syk]);
  const vis = useMemo(() => rader.filter((r) => (alle || !r.laast || sok || r.eier) && (syk || !r.syk || sok || r.eier) && (!sektor || r.sektor === sektor) && (!fi || fi.f(r)) && (!sok || `${r.navn} ${r.symbol} ${r.bransje}`.toLowerCase().includes(sok.toLowerCase()))).sort((a, b) => {
    const x = a[sort.k], y = b[sort.k];
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    const c = typeof x === "string" ? x.localeCompare(String(y), "nb") : Number(x) - Number(y);
    return sort.ned ? -c : c;
  }), [rader, sok, sektor, sort, alle, fi, syk]);
  const hode = (k: keyof Rad, n: string, h = true) => <th key={k} className={h ? "t-h" : ""} aria-sort={sort.k === k ? (sort.ned ? "descending" : "ascending") : "none"}><button type="button" onClick={() => setSort((s) => ({ k, ned: s.k === k ? !s.ned : k !== "navn" && k !== "rang" }))}>{n}{sort.k === k ? (sort.ned ? " ↓" : " ↑") : ""}</button></th>;
  return (
    <>
      <div className="g-filter">
        <label><span className="g-skjult">Søk</span><input type="search" placeholder="Søk etter selskap" value={sok} onChange={(e) => setSok(e.target.value)} /></label>
        <label><span className="g-skjult">Sektor</span><select value={sektor} onChange={(e) => setSektor(e.target.value)}><option value="">Alle sektorer</option>{sektorer.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label><span className="g-skjult">Filter</span><select value={filter} onChange={(e) => { const v = e.target.value as keyof typeof FILTER; setFilter(v); if (v === "magisk") setSort({ k: "rang", ned: false }); if (v === "kvalitet") setSort({ k: "kval", ned: true }); }}><option value="">Uten filter</option>{Object.entries(FILTER).map(([k, x]) => x && <option key={k} value={k}>{x.navn}</option>)}</select></label>
        {rader.some((r) => r.laast) && <label className="g-sjekk"><input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} />Vis også låste aksjer</label>}
        {rader.some((r) => r.syk) && <label className="g-sjekk"><input type="checkbox" checked={syk} onChange={(e) => { setSyk(e.target.checked); if (e.target.checked) setAlle(true); }} />Vis også olje, shipping, laks og andre sykliske</label>}
      </div>
      {fi && <p className="g-merk">{fi.tekst} Et filter finner kandidater. Det er ikke et råd om å kjøpe. <Kap id={fi.kap} kort /></p>}
      <div className="g-rull g-bred"><table className="g-tab g-aksjer"><thead><tr>{hode("navn", "Selskap", false)}{KOL.map((k) => hode(k.id, k.navn))}</tr></thead>
        <tbody>{vis.map((r) => <tr key={r.symbol}><td><Link href={`/spill/aksje/${r.symbol}`}>{r.navn}</Link><small>{r.bransje || r.sektor}{r.eier ? " · du eier" : ""}{r.kort ? ` · ${r.kort}` : ""}{r.laast ? " · låst til nivå 2" : ""}</small></td>{KOL.map((k) => <td key={k.id} className="t-h m">{k.f(r)}</td>)}</tr>)}</tbody></table></div>
      {!vis.length && <p className="g-tom">Ingen treff. Prøv et annet søk.</p>}
      <p className="g-hjelp">{vis.length} aksjer. ROIC vises for vanlige selskaper og ROE for banker og forsikring. Streken betyr at tallet mangler eller ikke gir mening, for eksempel P/E når selskapet går med underskudd. Kvalitet er antall oppfylte krav av dem som kan regnes ut. {syk ? "" : `${rader.filter((r) => r.syk && !r.eier).length} sykliske aksjer er skjult, fordi Compounding Quality unngår dem. `}Magisk plass er 1 for det selskapet som er best på pris og kapitalavkastning samlet.</p>
    </>
  );
}
