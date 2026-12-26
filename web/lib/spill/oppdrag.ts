// Oppdragene. Ingen av dem gir poeng for å handle, bare for analyse, tålmodighet og etterarbeid.
import type { Kort, TmRad, Vurdering, AnslagRad, HandelRad, Aksje } from "./base";
import { type Konto, dayDiff, osloDay, type Serie } from "./motor";
import { MAGISK_TOPP } from "./kvalitet";
import { brier } from "./poeng";
import { EKSTRA, REKKER } from "./opplaring/alle";
import type { Fremdrift } from "./opplaring/typer";

export type Oppdrag = { id: string; tittel: string; tekst: string; kap: string };
export const OPPDRAG: Oppdrag[] = [
  { id: "forste", tittel: "Det første solide kortet", tekst: "Lever et kjøpskort som får minst 6 av 10 poeng.", kap: "24" },
  { id: "verdiskaper", tittel: "Verdiskaperen", tekst: "Finn et selskap der ROIC er over 15 % og fri kontantstrøm gir over 5 % avkastning. Lever et kort med minst 6 poeng.", kap: "13" },
  { id: "staaover", tittel: "Nei takk", tekst: "Lever et kort med minst 6 poeng, og velg å stå over. Å la være å kjøpe er også en beslutning.", kap: "25" },
  { id: "margin", tittel: "Billig nok", tekst: "Lever et kort med minst 25 % sikkerhetsmargin og minst 7 poeng.", kap: "24" },
  { id: "bank", tittel: "Bankmannen", tekst: "Verdsett en bank eller et forsikringsselskap med P/B fra ROE, og få minst 6 poeng.", kap: "21a" },
  { id: "balanse", tittel: "Sterk balanse", tekst: "Lever et kort med minst 7 poeng på et selskap der gjelden er under 80 % av egenkapitalen og kan betales ned på under fire år.", kap: "14" },
  { id: "varsel", tittel: "Detektiven", tekst: "Lever et kort på et selskap med minst to varseltegn, og forklar dem grundig (minst 150 tegn).", kap: "9a" },
  { id: "billigere", tittel: "Hvorfor er naboen billigere?", tekst: "Velg en konkurrent med lavere P/E, og forklar forskjellen (minst 150 tegn).", kap: "22" },
  { id: "forbedret", tittel: "Bedre andre gang", tekst: "Forbedre et kort med minst 2 poeng fra første til siste forsøk.", kap: "25" },
  { id: "fasit", tittel: "Lærdommen", tekst: "Svar på en fasit-runde og skriv hva du lærte.", kap: "25" },
  { id: "rapport", tittel: "Rapportdag", tekst: "Vurder en aksje du eier innen to døgn etter at kvartalsrapporten kom.", kap: "10a" },
  { id: "spredt", tittel: "Kvalitetsporteføljen", tekst: "Eie 15–20 aksjer i minst fire sektorer. Bygg den over flere måneder, én god analyse om gangen.", kap: "25" },
  { id: "rolig", tittel: "Tålmodighet", tekst: "Eie minst tre aksjer i 60 dager uten å selge noe.", kap: "25" },
  { id: "tm3", tittel: "Tidsreisende", tekst: "Få minst 6 av 10 poeng i tre situasjoner i tidsmaskinen.", kap: "24" },
  { id: "kalibrert", tittel: "Godt kalibrert", tekst: "Ha minst 10 avgjorte anslag med Brier-poeng under 0,24.", kap: "25" },
  { id: "kvalitet", tittel: "Kvalitetsjegeren", tekst: "Lever et kort med minst 7 poeng på et selskap som oppfyller minst to av tre av kravene til kvalitet.", kap: "28" },
  { id: "typer", tittel: "Tre slags selskaper", tekst: "Lever kort med minst 6 poeng på tre ulike typer selskap: treg, solid, rask, snuoperasjon eller skjult verdi.", kap: "32" },
  { id: "magisk", tittel: "Fra liste til analyse", tekst: `Velg et av de ${MAGISK_TOPP} øverste i den magiske formelen, og finn ut om det er billig av en god grunn. Lever et kort med minst 7 poeng.`, kap: "32" },
  { id: "avkastning", tittel: "Hva kan jeg vente å tjene?", tekst: "Lever et kort med vekstmodellen og 10 % krav, med minst 7 poeng.", kap: "31" },
  { id: "verktoy", tittel: "Hele verktøykassen", tekst: "Bestå quizene i kapittel 28 til 36.", kap: "28" },
  { id: "rekke-bank", tittel: "Bankrekken", tekst: "Fullfør de tre oppdragene om banker under Opplæring.", kap: "21a" },
  { id: "rekke-rapport", tittel: "Rapportrekken", tekst: "Fullfør de tre oppdragene om årsrapporten under Opplæring.", kap: "34" },
  { id: "rekke-portefolje", tittel: "Porteføljerekken", tekst: "Fullfør de tre oppdragene om porteføljen under Opplæring.", kap: "25" },
  { id: "rekke-verdsettelse", tittel: "Verdsettelsesrekken", tekst: "Fullfør de tre oppdragene om verdsettelse under Opplæring.", kap: "31" },
];
const VERKTOY = ["28", "29", "30", "31", "32", "33", "34", "35", "36"];

type Inn = { kort: Kort[]; tm: TmRad[]; vurderinger: Vurdering[]; anslag: AnslagRad[]; handler: HandelRad[]; aksjer: Record<string, Aksje>; closes: Record<string, Serie>; konto: Konto; today: string; bestatt?: Set<string>; kurs?: Record<string, Fremdrift | undefined> };

/** Hvilke oppdrag som er fullført, ut fra det som ligger i databasen. */
export function sjekkOppdrag(L: Inn): { id: string; detalj: string }[] {
  const ut: { id: string; detalj: string }[] = [];
  const levert = L.kort.filter((k) => k.siste !== null && k.snap).sort((a, b) => a.id - b.id);
  const navn = (k: Kort) => k.snap?.navn ?? k.symbol;
  const kort = (id: string, f: (k: Kort) => boolean) => { const k = levert.find(f); if (k) ut.push({ id, detalj: navn(k) }); };
  const t = (k: Kort, id: string) => k.snap?.tall[id] ?? null;
  kort("forste", (k) => k.siste! >= 6);
  kort("verdiskaper", (k) => k.siste! >= 6 && (t(k, "roic") ?? 0) > 15 && (t(k, "fcfy") ?? 0) > 5);
  kort("staaover", (k) => k.siste! >= 6 && k.status === "stå over");
  kort("margin", (k) => k.siste! >= 7 && (k.snap!.margin ?? 0) >= 25);
  kort("bank", (k) => k.siste! >= 6 && k.data.verdi?.metode === "bank" && k.snap!.bank);
  kort("balanse", (k) => { const de = t(k, "de"), nf = t(k, "ngfcf"); return k.siste! >= 7 && !k.snap!.bank && de !== null && de < 80 && nf !== null && nf < 4; });
  kort("varsel", (k) => k.snap!.varsler.length >= 2 && (k.data.varsel ?? "").trim().length >= 150);
  kort("billigere", (k) => { const a = t(k, "pe"), b = k.snap!.konkurrent?.tall.pe ?? null; return a !== null && b !== null && b < a && (k.data.konkurrentTekst ?? "").trim().length >= 150; });
  kort("forbedret", (k) => k.forste !== null && k.siste! - k.forste >= 2);
  kort("kvalitet", (k) => { const q = k.snap!.kvalitet; return k.siste! >= 7 && !!q && q.av >= 5 && q.ok / q.av >= 2 / 3 - 1e-9; });
  kort("magisk", (k) => k.siste! >= 7 && !!k.snap!.magisk && k.snap!.magisk <= MAGISK_TOPP);
  kort("avkastning", (k) => k.siste! >= 7 && k.data.verdi?.metode === "vekst" && k.data.verdi.krav >= 10);
  if (new Set(levert.filter((k) => k.siste! >= 6 && k.data.type && k.data.type !== "syklisk").map((k) => k.data.type)).size >= 3) ut.push({ id: "typer", detalj: "" });
  if (L.bestatt && VERKTOY.every((x) => L.bestatt!.has(x))) ut.push({ id: "verktoy", detalj: "" });
  for (const r of REKKER) if (L.kurs && EKSTRA.filter((x) => x.rekke === r.id).every((x) => L.kurs![x.id]?.ferdig)) ut.push({ id: `rekke-${r.id}`, detalj: "" });
  const f = L.vurderinger.find((v) => v.type === "fasit" && v.svart && (v.svar?.laerdom ?? "").trim().length >= 20);
  if (f) ut.push({ id: "fasit", detalj: f.symbol });
  const r = L.vurderinger.find((v) => v.type === "rapport" && v.svart && dayDiff(v.opened, osloDay(v.svart)) <= 2);
  if (r) ut.push({ id: "rapport", detalj: r.symbol });
  const p = L.konto.positions;
  if (p.length >= 15 && p.length <= 20 && new Set(p.map((x) => L.aksjer[x.symbol]?.sector ?? x.symbol)).size >= 4) ut.push({ id: "spredt", detalj: `${p.length} aksjer` });
  const salg = L.handler.filter((h) => h.side === "salg").map((h) => h.day).sort().at(-1);
  const tredje = p.map((x) => x.since).sort()[2];
  const fra = tredje && salg && salg > tredje ? salg : tredje;
  if (fra && dayDiff(fra, L.today) >= 60) ut.push({ id: "rolig", detalj: `${p.length} aksjer` });
  if (L.tm.filter((x) => x.poeng >= 6).length >= 3) ut.push({ id: "tm3", detalj: "" });
  const a = L.anslag.filter((x) => x.utfall !== null).map((x) => ({ p: x.p, outcome: x.utfall! }));
  if (a.length >= 10 && brier(a)! < 0.24) ut.push({ id: "kalibrert", detalj: `${a.length} anslag` });
  return ut;
}
