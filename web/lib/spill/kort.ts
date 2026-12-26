// Kjøpskortet: feltene, hva som må være fylt ut, og regelsjekken som finner hull uten KI.
import { erSyklisk, forventet, type Type, typeNavn } from "./kvalitet";
import { METODER, resultat, sluttandel, type Verdsettelse } from "./verdi";

export type KortData = {
  modell?: string;
  type?: Type | "";
  tall?: Record<string, string>;
  varsel?: string;
  verdi?: Verdsettelse;
  verdiTekst?: string;
  fv?: { g?: number; pe?: number; ar?: number }; // forventet avkastning: vekst, P/E til slutt og antall år
  konkurrent?: string;
  konkurrentTekst?: string;
  grunn1?: string;
  grunn2?: string;
  p91?: number | null;
  p365?: number | null;
  pTekst?: string;
  salg?: string;
  over?: number | null;
  under?: number | null;
  vekt?: number | null;
  vektTekst?: string;
};
/** Tallene slik de var da kortet ble levert, så fasiten sammenlignes med det du faktisk visste. */
export type Snap = {
  dato: string; navn: string; sektor: string | null; bransje: string | null; bank: boolean; valuta: string; fx: number | null; kurs: number | null;
  tall: Record<string, number | null>; varsler: { id: string; navn: string; tekst: string; kap: string }[];
  konkurrent: { symbol: string; navn: string; tall: Record<string, number | null> } | null; verdi: number | null; margin: number | null; historisk: number | null;
  kvalitet?: { ok: number; av: number }; magisk?: number | null;
};
export type Krit = "forretning" | "regnskap" | "verdi" | "risiko" | "plan";
export const KRITERIER: { id: Krit; navn: string; sporsmal: string }[] = [
  { id: "forretning", navn: "Forretningen", sporsmal: "Forstår du hvordan selskapet tjener penger, og hva som beskytter det?" },
  { id: "regnskap", navn: "Regnskapet", sporsmal: "Tolker du tallene riktig, også varseltegnene?" },
  { id: "verdi", navn: "Verdien", sporsmal: "Er forutsetningene realistiske og begrunnet?" },
  { id: "risiko", navn: "Risikoen", sporsmal: "Er grunnene til at det kan gå galt konkrete og viktige?" },
  { id: "plan", navn: "Planen", sporsmal: "Henger sannsynlighet, størrelse og salgsregel sammen?" },
];
export type Hull = { krit: Krit; tekst: string; kap: string; tung?: boolean };
export type Sensor = { poeng: Record<Krit, number>; sum: number; hull: Hull[]; bra: string; motargument: string; kilde: "ki" | "regler"; modell?: string; tid: string };

export const TALL_VANLIG = ["omsv", "ebitm", "roic", "fcf", "ngebitda"];
export const TALL_BANK = ["omsv", "roe", "pb", "ekandel", "payout"];
export const kortTall = (bank: boolean) => (bank ? TALL_BANK : TALL_VANLIG);

export const MIN = { modell: 80, tall: 20, varsel: 30, verdiTekst: 60, konkurrentTekst: 40, grunn: 40, pTekst: 20, salg: 40, vektTekst: 30, svarMot: 30 } as const;
const len = (s?: string) => (s ?? "").trim().length;

/** Hva som mangler før kortet kan leveres. Steg er nummeret på delen i skjemaet. */
export function mangler(d: KortData, o: { bank: boolean; varsler: number; kurs: number | null }): { steg: number; tekst: string }[] {
  const m: { steg: number; tekst: string }[] = [];
  const kort = (steg: number, navn: string, s: string | undefined, min: number) => { if (len(s) < min) m.push({ steg, tekst: len(s) ? `${navn}: skriv litt mer (${len(s)} av minst ${min} tegn)` : `${navn} mangler` }); };
  if (!d.type) m.push({ steg: 1, tekst: "Velg hva slags selskap det er" });
  kort(1, "Forretningsmodell", d.modell, MIN.modell);
  const t = kortTall(o.bank).filter((id) => len(d.tall?.[id]) < MIN.tall).length;
  if (t) m.push({ steg: 2, tekst: `Kommentar til ${t} av 5 tall mangler eller er for kort (minst ${MIN.tall} tegn)` });
  if (o.varsler) kort(3, "Kommentar til varseltegnene", d.varsel, MIN.varsel);
  const r = d.verdi ? resultat(d.verdi, o.kurs) : null;
  if (!r || r.snitt === null) m.push({ steg: 4, tekst: "Fyll ut alle tallene i de tre scenarioene" });
  kort(4, "Begrunnelse for forutsetningene", d.verdiTekst, MIN.verdiTekst);
  if (!d.konkurrent) m.push({ steg: 5, tekst: "Velg en konkurrent" });
  kort(5, "Sammenligning med konkurrenten", d.konkurrentTekst, MIN.konkurrentTekst);
  kort(6, "Første grunn til at det går galt", d.grunn1, MIN.grunn);
  kort(6, "Andre grunn til at det går galt", d.grunn2, MIN.grunn);
  for (const [k, n] of [["p91", "3 måneder"], ["p365", "12 måneder"]] as const) { const p = d[k]; if (!p || p < 1 || p > 99) m.push({ steg: 7, tekst: `Sannsynligheten for ${n} mangler (1–99 %)` }); }
  kort(7, "Begrunnelse for sannsynligheten", d.pTekst, MIN.pTekst);
  kort(8, "Salgsregel", d.salg, MIN.salg);
  if (!d.under || (o.kurs && d.under >= o.kurs)) m.push({ steg: 8, tekst: "Skriv en kurs under dagens som gjør at du må vurdere på nytt" });
  if (!d.over || (o.kurs && d.over <= o.kurs)) m.push({ steg: 8, tekst: "Skriv en kurs over dagens som gjør at du må vurdere på nytt" });
  if (d.vekt === null || d.vekt === undefined || d.vekt < 1 || d.vekt > 20) m.push({ steg: 9, tekst: "Velg størrelse mellom 1 og 20 % av kontoen" });
  kort(9, "Begrunnelse for størrelsen", d.vektTekst, MIN.vektTekst);
  return m;
}

const p0 = (v: number) => `${v.toFixed(0).replace("-", "−")} %`;
const p1 = (v: number) => `${v.toFixed(1).replace(".", ",").replace("-", "−")} %`;

/** Finner hull med faste regler. «Tung» betyr at delen ikke kan få full pott hos sensoren. */
export function regelsjekk(d: KortData, s: Snap): Hull[] {
  const h: Hull[] = [];
  const add = (krit: Krit, tekst: string, kap: string, tung = false) => h.push({ krit, tekst, kap, tung });
  const v = d.verdi;
  const alt = [d.modell, d.verdiTekst, d.grunn1, d.grunn2, d.salg, d.konkurrentTekst].join(" ").toLowerCase();
  // Forretning
  if (len(d.modell) < 140) add("forretning", "Forretningsmodellen er kort. Hvem er kundene, og hva hindrer konkurrenter i å ta dem?", "11");
  if (!/fortrinn|konkurran|kostnad|merkevare|patent|skala|nettverk|bytte|lisens|markedsandel|monopol|teknolog|kontrakt/i.test(d.modell ?? "")) add("forretning", "Du nevner ikke noe konkurransefortrinn. Skriv hva det er, eller at selskapet ikke har noe.", "11", true);
  // Selskapstypen skal stemme med tallene (Lynch, kapittel 32)
  if (d.type && erSyklisk(s) && !["syklisk", "snu", "skjult"].includes(d.type)) add("forretning", `Bransjen er syklisk, men du har valgt «${typeNavn(d.type).toLowerCase()}». Hvorfor følger ikke resultatet råvareprisen eller økonomien?`, "32", !/syklus|syklisk|kontrakt|normal/i.test(alt));
  if (d.type === "rask" && s.historisk !== null && s.historisk < 10) add("forretning", `Du kaller selskapet en rask vokser, men omsetningen har vokst ${p0(s.historisk)} i året. Hva skal endre seg?`, "32", true);
  if (d.type === "snu" && !/kontant|gjeld|lån|refinans|emisjon|likvid/i.test(alt)) add("risiko", "I en snuoperasjon er det viktigste om pengene rekker. Skriv om kontanter, gjeld og forfall.", "32", true);
  // Regnskap
  const tekst = kortTall(s.bank).map((k) => d.tall?.[k] ?? "").join(" ");
  if (tekst.length < 260) add("regnskap", "Kommentarene til tallene er korte. Skriv hva som er årsaken til tallet, ikke bare om det er høyt eller lavt.", "9");
  if (s.varsler.length >= 2 && len(d.varsel) < 90) add("regnskap", `Selskapet har ${s.varsler.length} varseltegn (${s.varsler.map((x) => x.navn.toLowerCase()).slice(0, 3).join(", ")}). Kommenter hvert av dem.`, "9a", true);
  const ng = s.tall.ngebitda;
  if (!s.bank && ng !== null && ng !== undefined && ng > 3 && !/gjeld|lån|obligasjon|forfall|rente/i.test(alt + tekst + (d.varsel ?? ""))) add("regnskap", `Netto gjeld er ${ng.toFixed(1).replace(".", ",")} ganger EBITDA, men du skriver ikke noe om gjelden.`, "14", true);
  if (s.tall.fcf !== null && s.tall.fcf !== undefined && s.tall.fcf < 0 && !/kontantstrøm|invester|capex/i.test(tekst)) add("regnskap", "Den frie kontantstrømmen er negativ. Forklar hvor pengene går.", "18", true);
  // Verdi
  if (v) {
    const r = resultat(v, s.kurs);
    const { svak, normal, sterk } = r.per;
    if (svak !== null && normal !== null && sterk !== null && !(svak < normal && normal < sterk)) add("verdi", "Scenarioene er ikke i rekkefølge. Det svake skal gi lavest verdi og det sterke høyest.", "18", true);
    if (svak !== null && s.kurs && svak > s.kurs) add("verdi", "Selv det svake scenarioet gir en verdi over kursen. Er det svakt nok? Hva ville skjedd i et dårlig år?", "18", true);
    if (normal !== null && svak !== null && sterk !== null && normal > 0 && (sterk - svak) / normal < 0.25) add("verdi", "De tre scenarioene ligger nesten likt. Framtiden er mer usikker enn det.", "18");
    if (r.margin !== null && r.margin > 60) add("verdi", `En sikkerhetsmargin på ${p0(r.margin)} er uvanlig høy. Sjekk forutsetningene før du tror at markedet tar så mye feil.`, "24");
    if ((v.metode === "dcf" || v.metode === "utvidet")) {
      if (v.krav < 7) add("verdi", `Et avkastningskrav på ${p1(v.krav)} er lavt for en aksje. 8–10 % er vanlig for store norske selskaper.`, "17", true);
      if (v.langsiktig > 3) add("verdi", `Evig vekst på ${p1(v.langsiktig)} er høyere enn det økonomien vokser over tid. Bruk 1–2,5 %.`, "19", true);
      const a = sluttandel(v, v.scenarier.normal);
      if (a !== null && a > 75) add("verdi", `${p0(a)} av verdien ligger etter år 10. Da er svaret svært følsomt for vekst og avkastningskrav.`, "19");
      const g = v.scenarier.normal.vekst;
      if (g !== undefined && s.historisk !== null && g > Math.max(5, s.historisk + 8)) add("verdi", `Normalscenarioet har ${p0(g)} vekst i året, mot ${p0(s.historisk)} de siste årene. Hva gjør at det går raskere nå?`, "18", true);
    }
    if (v.metode === "pe" && s.tall.pe && v.scenarier.normal.multippel && v.scenarier.normal.multippel > s.tall.pe * 1.4) add("verdi", `Du bruker P/E ${v.scenarier.normal.multippel} i normalscenarioet, mens aksjen handles til ${s.tall.pe.toFixed(1).replace(".", ",")}. Begrunn hvorfor den skal prises høyere.`, "22", true);
    if (v.metode === "bank" && v.scenarier.normal.roe && s.tall.roe && v.scenarier.normal.roe > s.tall.roe + 4) add("verdi", `Du regner med ROE på ${p0(v.scenarier.normal.roe)}, mot ${p0(s.tall.roe)} nå. Hva får den opp?`, "21a", true);
    if (s.bank && v.metode !== "bank" && v.metode !== "pe") add("verdi", "Dette er en bank eller et finansselskap. DCF og EV/EBITDA passer dårlig. Bruk P/B fra ROE eller P/E.", "21a", true);
    if (!s.bank && v.metode === "bank") add("verdi", "P/B fra ROE er laget for banker og forsikring. Velg en annen metode.", "22", true);
    if (/energy|marine|materials|shipping|oil|metal|chemical|farm/i.test(`${s.sektor} ${s.bransje}`) && !/syklus|syklisk|normal|snitt|rate|pris|topp|bunn/i.test(d.verdiTekst ?? "")) add("verdi", "Bransjen er syklisk. Skriv om inntjeningen du bruker, er fra et godt, normalt eller dårlig år.", "21a", true);
  }
  // Forventet avkastning, når den er fylt ut
  const pe = s.tall.pe ?? null, fv = d.fv;
  if (fv?.g !== undefined && fv.pe !== undefined && fv.ar !== undefined && pe) {
    const f = forventet({ g: fv.g, peNa: pe, peSlutt: fv.pe, ar: fv.ar, utbytte: s.tall.dy ?? 0 });
    if (fv.pe > pe * 1.1) add("verdi", `Du regner med at P/E stiger fra ${pe.toFixed(1).replace(".", ",")} til ${String(fv.pe).replace(".", ",")}. Da kommer deler av avkastningen fra håpet om at andre betaler mer. Prøv med samme P/E som nå.`, "31", true);
    if (fv.g > 15 && (s.historisk === null || fv.g > s.historisk + 8)) add("verdi", `${p0(fv.g)} vekst i året i ${fv.ar} år er det svært få selskaper som klarer.`, "31", true);
    if (f && f.noyaktig < 7 && (d.p365 ?? 50) > 55) add("plan", `Med dine egne tall gir aksjen ${p1(f.noyaktig)} i året. Det er lite for en aksje, men du tror likevel at den slår indeksen.`, "31", true);
  }
  // Risiko
  const like = (a?: string, b?: string) => { const x = new Set((a ?? "").toLowerCase().match(/[a-zæøå]{5,}/g) ?? []), y = ((b ?? "").toLowerCase().match(/[a-zæøå]{5,}/g) ?? []); return y.length ? y.filter((w) => x.has(w)).length / y.length : 0; };
  if (like(d.grunn1, d.grunn2) > 0.6) add("risiko", "De to grunnene er nesten den samme. Finn én til, for eksempel fra regnskapet eller konkurrentene.", "25", true);
  if (!/\d/.test(`${d.grunn1} ${d.grunn2}`)) add("risiko", "Ingen av grunnene har tall. Hvor mye måtte prisen, volumet eller marginen falle?", "25");
  if (len(d.konkurrentTekst) < 80) add("risiko", "Sammenligningen med konkurrenten er kort. Hvorfor er den ene dyrere enn den andre?", "22");
  // Plan
  const p = d.p365 ?? 50, m = s.margin;
  if (p >= 80 || p <= 20) add("plan", `${p} % er svært sikkert. Over ett år slår sjelden mer enn seks av ti gode aksjevalg indeksen.`, "25", true);
  if (m !== null && m > 20 && p < 50) add("plan", "Du mener aksjen er billig, men tror ikke den slår indeksen. Forklar hvorfor.", "25", true);
  if (m !== null && m < 0 && p > 55) add("plan", "Verdien din er lavere enn kursen, men du tror at aksjen slår indeksen. Det henger ikke sammen.", "24", true);
  if ((d.vekt ?? 0) >= 12 && (m === null || m < 20)) add("plan", `${d.vekt} % av kontoen er en stor posisjon med ${m === null ? "ukjent" : p0(m)} sikkerhetsmargin.`, "25", true);
  if (!/\d|resultat|margin|rapport|gjeld|markedsandel|kontrakt|utbytte|tese/i.test(d.salg ?? "")) add("plan", "Salgsregelen er vanskelig å sjekke. Skriv hva som må skje i tall eller hendelser.", "25", true);
  return h;
}

/** Poeng uten KI: starter på 2 per del og trekker for hullene. */
export function regelpoeng(hull: Hull[]): Record<Krit, number> {
  const out = {} as Record<Krit, number>;
  for (const k of KRITERIER) {
    const x = hull.filter((h) => h.krit === k.id);
    out[k.id] = Math.max(0, 2 - x.filter((h) => h.tung).length - (x.some((h) => !h.tung) ? 0.5 : 0));
  }
  return out;
}
export const sumPoeng = (p: Record<Krit, number>) => Math.round(KRITERIER.reduce((s, k) => s + p[k.id], 0));
export const metodenavn = (m?: string) => METODER.find((x) => x.id === m)?.navn ?? "–";
