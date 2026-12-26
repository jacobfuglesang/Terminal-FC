// Opplæringen i aksjespillet: stegtypene, og reglene for når et steg og et oppdrag er bestått.
// Rene funksjoner uten database. De brukes både i nettleseren (svar med en gang) og på serveren (låsen).
import { type Navn, omvendt, resultat, vekstAvkastning, verdi, type Verdsettelse } from "../verdi";
import { FJ, SB } from "./selskaper";

export type Alt = { tekst: string; ok?: boolean; hvorfor: string };
export type Tabell = { hode: string[]; rader: (string | number)[][]; note?: string };
export type Kriterium = { navn: string; re: RegExp };
/** Feltet i øvingskortet som svaret fyller ut. */
export type Felt = "type" | "modell" | "varsel" | "verdi" | "verdiTekst" | "konkurrentTekst" | "grunn1" | "grunn2" | "p91" | "p365" | "pTekst" | "salg" | "under" | "over" | "vekt" | "vektTekst" | `tall.${string}`;

type Base = { id: string; tittel: string };
export type LesSteg = Base & { t: "les"; tekst: string[]; punkter?: string[]; tabell?: Tabell; etter?: string[]; ord?: string[] };
export type EksempelSteg = Base & { t: "eksempel"; intro: string; felt: { navn: string; tekst: string; hvorfor: string }[] };
export type ValgSteg = Base & { t: "valg"; tekst?: string[]; tabell?: Tabell; sporsmal: string; alt: Alt[]; felt?: Felt; verdier?: string[] };
export type FlereSteg = Base & { t: "flere"; tekst?: string[]; tabell?: Tabell; sporsmal: string; alt: Alt[] };
export type TallSteg = Base & { t: "tall"; tekst?: string[]; tabell?: Tabell; sporsmal: string; svar: number; slingring: number; enhet: string; hint: string; losning: string };
export type HullSteg = Base & { t: "hull"; intro?: string; tabell?: Tabell; tekst: string; hull: Record<string, { valg: string[]; ok: string; hvorfor: string }>; felt?: Felt };
export type SkrivSteg = Base & { t: "skriv"; tekst?: string[]; punkter?: string[]; tabell?: Tabell; sporsmal: string; min: number; krav: Kriterium[]; start?: string; fasit: string; felt?: Felt; maalestokk: string };
export type VerdiSteg = Base & { t: "verdi"; tekst: string[]; felt: "verdi"; grunnlag: Omit<Verdsettelse, "scenarier" | "vekter">; kurs: number; hint: { vekst: string; multippel: string }; peNa: number; krav: Record<Navn, [number, number]> };
export type SkyvSteg = Base & { t: "skyv"; tekst: string[]; ruter: { felt: Felt; navn: string; min: number; maks: number; start: number; enhet: string; ok: [number, number]; lav: string; hoy: string }[]; ros: string };
export type GrenseSteg = Base & { t: "grense"; tekst: string[]; kurs: number };
/** Prøv deg fram: flytt på bryterne til målet er nådd. */
export type LekSteg = Base & { t: "lek"; tekst: string[]; modell: "vekst" | "omvendt" | "bank"; brytere: { id: string; navn: string; min: number; maks: number; steg: number; start: number; enhet: string }[]; mal: string; ferdig: string };
export type FordelSteg = Base & { t: "fordel"; tekst: string[]; rader: { id: string; navn: string; sektor: string; om: string }[]; maks: number; maksSektor: number; minAntall: number; kontant: [number, number]; ros: string };
export type Steg = LesSteg | EksempelSteg | ValgSteg | FlereSteg | TallSteg | HullSteg | SkrivSteg | VerdiSteg | SkyvSteg | GrenseSteg | LekSteg | FordelSteg;

/** Svaret på ett steg. v er det du har skrevet eller valgt, forsok er antall ganger du har sjekket, s er om akkurat dette svaret er sjekket, ok er om det er godkjent. */
export type Svar = { v?: unknown; forsok?: number; s?: boolean; ok?: boolean; forste?: boolean; ki?: string };
export type OppdragId = string;
export type Kursoppdrag = { id: OppdragId; rekke: Rekke; nr: number; tittel: string; laerer: string; del: string; min: number; historie: string; steg: Steg[]; mer: { kap: string; tekst: string }[] };
export type Rekke = "hoved" | "bank" | "rapport" | "portefolje" | "verdsettelse";

export const erOppgave = (s: Steg) => s.t !== "les" && s.t !== "eksempel";
export const tallFra = (x: unknown): number | null => { if (typeof x === "number") return Number.isFinite(x) ? x : null; if (typeof x !== "string" || !x.trim()) return null; const v = Number(x.replace(/[\s\u00a0%]/g, "").replace("−", "-").replace(",", ".")); return Number.isFinite(v) ? v : null; };
const ordtall = (s: unknown) => (typeof s === "string" ? s.trim().length : 0);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Verdien i scenariosteget slik den er nå, klar til å regnes ut med samme motor som i kjøpskortet. */
export function verdiAv(s: VerdiSteg, v: unknown): Verdsettelse {
  const o = obj(v), sc = (n: Navn) => { const x = obj(o[n]); return { vekst: tallFra(x.vekst) ?? undefined, multippel: tallFra(x.multippel) ?? undefined }; }, w = obj(o.vekter);
  return { ...s.grunnlag, scenarier: { svak: sc("svak"), normal: sc("normal"), sterk: sc("sterk") }, vekter: { svak: tallFra(w.svak) ?? 25, normal: tallFra(w.normal) ?? 50, sterk: tallFra(w.sterk) ?? 25 } };
}
/** Hva som er galt med scenarioene. Tom liste betyr godkjent. */
export function verdiFeil(s: VerdiSteg, v: unknown): string[] {
  const x = verdiAv(s, v), r = resultat(x, s.kurs), navn = { svak: "svake", normal: "normale", sterk: "sterke" } as const, ut: string[] = [];
  for (const n of ["svak", "normal", "sterk"] as const) {
    const c = x.scenarier[n];
    if (c.vekst === undefined || c.multippel === undefined) { ut.push(`Fyll ut vekst og P/E i det ${navn[n]} scenarioet.`); continue; }
    if (c.vekst < s.krav[n][0]) ut.push(`${pst(c.vekst)} vekst i det ${navn[n]} scenarioet er svært lavt for dette selskapet. ${s.hint.vekst}`);
    if (c.vekst > s.krav[n][1]) ut.push(n === "svak" ? `${pst(c.vekst)} vekst er ikke svakt nok. Tenk deg ti dårlige år, og gå lavere enn i historikken.` : `${pst(c.vekst)} vekst i det ${navn[n]} scenarioet er mer enn tallene støtter. ${s.hint.vekst}`);
    if (c.multippel > s.peNa * 1.02) ut.push(`P/E ${String(c.multippel).replace(".", ",")} i det ${navn[n]} scenarioet er høyere enn i dag. Da regner du med at andre vil betale mer. Bruk ${String(s.peNa).replace(".", ",")} eller lavere.`);
    if (c.multippel < 6) ut.push(`P/E ${String(c.multippel).replace(".", ",")} er lavere enn det nesten alle friske selskaper handles til.`);
  }
  if (ut.length) return ut;
  if (!(r.per.svak! < r.per.normal! && r.per.normal! < r.per.sterk!)) ut.push("Det svake scenarioet skal gi lavest verdi, og det sterke høyest.");
  const w = x.vekter.svak + x.vekter.normal + x.vekter.sterk;
  if (Math.abs(w - 100) > 0.5) ut.push(`Sannsynlighetene blir ${Math.round(w)} % til sammen. De skal bli 100 %.`);
  if (Math.min(x.vekter.svak, x.vekter.sterk) < 5) ut.push("Gi både det svake og det sterke scenarioet minst 5 %. Overraskelser skjer.");
  return ut;
}
const pst = (v: number) => `${String(Math.round(v * 10) / 10).replace(".", ",").replace("-", "−")} %`;

export type Fordeling = { sum: number; kontant: number; antall: number; sektor: [string, number][]; feil: string[] };
export function fordelStatus(s: FordelSteg, v: unknown): Fordeling {
  const o = obj(v), w = s.rader.map((r) => ({ r, w: Math.max(0, tallFra(o[r.id]) ?? 0) }));
  const sum = w.reduce((a, x) => a + x.w, 0), sek = new Map<string, number>();
  for (const x of w) if (x.w > 0) sek.set(x.r.sektor, (sek.get(x.r.sektor) ?? 0) + x.w);
  const sektor = [...sek].sort((a, b) => b[1] - a[1]), antall = w.filter((x) => x.w > 0).length, kontant = 100 - sum, feil: string[] = [];
  const store = w.filter((x) => x.w > s.maks);
  if (sum > 100.01) feil.push(`Du har delt ut ${Math.round(sum)} %. Det er mer enn du har.`);
  if (store.length) feil.push(`${store.map((x) => x.r.navn).join(" og ")} har mer enn ${s.maks} %. Start lavere, så tåler du å ta feil.`);
  if (sektor.length && sektor[0][1] > s.maksSektor) feil.push(`${sektor[0][0]} er ${Math.round(sektor[0][1])} % av porteføljen. Hold deg under ${s.maksSektor} % i én sektor.`);
  if (antall < s.minAntall) feil.push(`Du har valgt ${antall} ${antall === 1 ? "selskap" : "selskaper"}. Velg minst ${s.minAntall}.`);
  if (sum <= 100.01 && kontant > s.kontant[1]) feil.push(`Du har ${Math.round(kontant)} % i kontanter. Bruk litt mer.`);
  if (sum <= 100.01 && kontant < s.kontant[0]) feil.push(`Du har bare ${Math.round(kontant)} % i kontanter. Hold av minst ${s.kontant[0]} % til neste gode idé.`);
  return { sum, kontant, antall, sektor, feil };
}

/** Er svaret riktig? Tar bare hensyn til det som er skrevet, ikke til hva nettleseren påstår. */
export function riktig(s: Steg, a: Svar | undefined): boolean {
  const v = a?.v;
  switch (s.t) {
    case "les": case "eksempel": return !!a?.ok;
    case "valg": return typeof v === "number" && !!s.alt[v]?.ok;
    case "flere": { const x = Array.isArray(v) ? v : []; return s.alt.every((y, i) => !!y.ok === x.includes(i)); }
    case "tall": { const x = tallFra(v); return x !== null && Math.abs(x - s.svar) <= s.slingring + 1e-9; }
    case "hull": { const o = obj(v); return Object.entries(s.hull).every(([k, h]) => o[k] === h.ok); }
    // Fritekst kan ikke rettes helt med regler. Er noe viktig utelatt, får du beskjed én gang, og så bestemmer du selv.
    case "skriv": return ordtall(v) >= s.min && String(v).trim() !== s.start && (mangler(s, String(v)).length === 0 || (a?.forsok ?? 0) >= 2);
    case "verdi": return verdiFeil(s, v).length === 0;
    case "skyv": { const o = obj(v); return s.ruter.every((r) => { const x = tallFra(o[r.felt]); return x !== null && x >= r.ok[0] && x <= r.ok[1]; }); }
    case "grense": { const o = obj(v), u = tallFra(o.under), h = tallFra(o.over); return u !== null && h !== null && grenseFeil(s, u, h).length === 0; }
    case "lek": return lekNaadd(s, v);
    case "fordel": return fordelStatus(s, v).feil.length === 0;
  }
}
/** Det som mangler i en fritekst. Står prikkene fra malen igjen, er ikke svaret ditt ennå. */
export const PRIKKER = "Bytt ut prikkene i malen med dine egne ord";
export const mangler = (s: SkrivSteg, tekst: string) => [...(tekst.includes("…") ? [PRIKKER] : []), ...s.krav.filter((k) => !k.re.test(tekst)).map((k) => k.navn)];
export function grenseFeil(s: GrenseSteg, u: number | null, h: number | null): string[] {
  const f: string[] = [];
  if (u === null || h === null) return ["Skriv begge grensene."];
  if (u >= s.kurs) f.push(`Den nederste grensen må være under dagens kurs på ${s.kurs} kr.`); else if (u > s.kurs * 0.93) f.push("Den nederste grensen er veldig nær kursen. Vanlige svingninger ville utløst den hver måned."); else if (u < s.kurs * 0.4) f.push("Den nederste grensen er så lav at skaden alt har skjedd når den slår inn.");
  if (h <= s.kurs) f.push(`Den øverste grensen må være over dagens kurs på ${s.kurs} kr.`); else if (h < s.kurs * 1.07) f.push("Den øverste grensen er veldig nær kursen. Vanlige svingninger ville utløst den hver måned."); else if (h > s.kurs * 3) f.push("Den øverste grensen er så høy at den neppe slår inn på mange år.");
  return f;
}

// ---------- Prøv deg fram ----------
/** Det bryterne gir akkurat nå. */
export function lekVerdi(s: LekSteg, v: unknown): { tall: number | null; tekst: string } {
  const o = obj(v), x = (id: string) => tallFra(o[id]) ?? s.brytere.find((b) => b.id === id)?.start ?? 0;
  if (s.modell === "vekst") {
    const a = vekstAvkastning({ metode: "vekst", krav: 10, langsiktig: 3, netto: 0, aksjer: FJ.aksjer, fx: 1, start: FJ.eps, ar: 10, utbytte: FJ.utbytte }, { vekst: x("vekst"), multippel: x("pe") }, x("kurs") || FJ.kurs);
    return { tall: a, tekst: a === null ? "–" : `${pst(a)} i året` };
  }
  if (s.modell === "omvendt") {
    const g = omvendt({ fcf: FJ.justertFcf * 1e6, krav: 10, langsiktig: 3, aksjer: FJ.aksjer * 1e6, fx: 1, kurs: x("kurs") });
    return { tall: g, tekst: g === null ? "–" : `Kursen krever ${pst(g)} vekst i året` };
  }
  const p = verdi({ metode: "bank", krav: 10, langsiktig: 3, netto: 0, aksjer: 1, fx: 1, start: SB.bvps }, { roe: x("roe") });
  return { tall: p === null ? null : p / SB.bvps, tekst: p === null ? "–" : `Verdi ${Math.round(p)} kr, P/B ${String(Math.round((p / SB.bvps) * 100) / 100).replace(".", ",")}` };
}
export function lekNaadd(s: LekSteg, v: unknown): boolean {
  if (!Object.keys(obj(v)).length) return false;
  const t = lekVerdi(s, v).tall;
  if (t === null) return false;
  const [lo, hi] = LEKMAL[s.id] ?? [Infinity, -Infinity];
  return t >= lo && t <= hi;
}
/** Hva svaret må ligge mellom for at målet er nådd. */
export const LEKMAL: Record<string, [number, number]> = { "m4-lek": [9.8, 10.4], "m4-lek2": [9.7, 10.4], "v2-lek": [5.6, 6.4], "b2-lek": [0.97, 1.03] };

// ---------- Fremdrift ----------
export type Fremdrift = { id: OppdragId; svar: Record<string, Svar>; steg: number; startet: string | null; ferdig: string | null; stjerner: number; oppdatert: string | null };
export const stegOk = (s: Steg, a: Svar | undefined) => riktig(s, a) && (s.t === "les" || s.t === "eksempel" || ((a?.forsok ?? 0) >= 1 && a?.s === true));
export const antallOk = (o: Kursoppdrag, svar: Record<string, Svar>) => o.steg.filter((s) => stegOk(s, svar[s.id])).length;
export const erFerdig = (o: Kursoppdrag, svar: Record<string, Svar>) => o.steg.length > 0 && antallOk(o, svar) === o.steg.length;
/** Tre stjerner for minst 85 % riktig på første forsøk, to for minst 60 %, ellers én. Bestått er bestått uansett. */
export function stjerner(o: Kursoppdrag, svar: Record<string, Svar>): number {
  if (!erFerdig(o, svar)) return 0;
  const q = o.steg.filter(erOppgave), n = q.filter((s) => svar[s.id]?.forste).length, p = q.length ? n / q.length : 1;
  return p >= 0.85 ? 3 : p >= 0.6 ? 2 : 1;
}

/** Bare kjente steg og rimelige lengder slipper inn i databasen. ok regnes ut på nytt, så låsen ikke kan omgås i nettleseren. */
export function rensSvar(o: Kursoppdrag, inn: unknown): Record<string, Svar> {
  const x = obj(inn), ut: Record<string, Svar> = {};
  for (const s of o.steg) {
    const a = obj(x[s.id]);
    if (!Object.keys(a).length) continue;
    const forsok = Math.max(0, Math.min(99, Math.round(tallFra(a.forsok) ?? 0)));
    const b: Svar = { v: rensVerdi(a.v), forsok, s: a.s === true, forste: a.forste === true, ...(typeof a.ki === "string" && a.ki ? { ki: a.ki.slice(0, 1500) } : {}) };
    if (s.t === "les" || s.t === "eksempel") b.ok = a.ok === true;
    b.ok = s.t === "les" || s.t === "eksempel" ? b.ok : stegOk(s, b);
    ut[s.id] = b;
  }
  return ut;
}
function rensVerdi(v: unknown, dyp = 0): unknown {
  if (typeof v === "string") return v.slice(0, 2500);
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean" || v === null || v === undefined) return v ?? null;
  if (Array.isArray(v)) return v.filter((x) => typeof x === "number").slice(0, 20);
  if (typeof v === "object" && dyp < 2) return Object.fromEntries(Object.entries(v as object).slice(0, 20).filter(([k]) => /^[\wæøå.]{1,20}$/i.test(k)).map(([k, x]) => [k, rensVerdi(x, dyp + 1)]));
  return null;
}
/** Slår sammen det som er lagret, med det nettleseren sender. Et godkjent svar blir aldri borte, selv om en gammel fane lagrer etterpå. */
export function flett(gammel: Record<string, Svar>, ny: Record<string, Svar>): Record<string, Svar> {
  const ut = { ...gammel };
  for (const [k, n] of Object.entries(ny)) { const g = gammel[k]; if (!g || n.ok || !g.ok) ut[k] = { ...n, forste: g?.forsok ? g.forste === true : n.forste }; }
  return ut;
}

/** Øvingskortet for Fjellvik, satt sammen av svarene i oppdrag 1–8. */
export function ovingskort(oppdrag: Kursoppdrag[], alle: Record<OppdragId, Fremdrift | undefined>): Partial<Record<Felt, string>> & { verdsettelse?: Verdsettelse } {
  const ut: Partial<Record<Felt, string>> & { verdsettelse?: Verdsettelse } = {};
  for (const o of oppdrag) for (const s of o.steg) {
    const a = alle[o.id]?.svar[s.id];
    if (!a || !stegOk(s, a)) continue;
    if (s.t === "skriv" && s.felt) ut[s.felt] = String(a.v);
    else if (s.t === "hull" && s.felt) ut[s.felt] = s.tekst.replace(/\{(\w+)\}/g, (_, k: string) => s.hull[k]?.ok ?? "");
    else if (s.t === "valg" && s.felt) ut[s.felt] = s.verdier?.[a.v as number] ?? s.alt[a.v as number]?.tekst;
    else if (s.t === "skyv") for (const r of s.ruter) ut[r.felt] = `${tallFra(obj(a.v)[r.felt])} ${r.enhet}`;
    else if (s.t === "grense") { ut.under = `${tallFra(obj(a.v).under)} kr`; ut.over = `${tallFra(obj(a.v).over)} kr`; }
    else if (s.t === "verdi") ut.verdsettelse = verdiAv(s, a.v);
  }
  return ut;
}
