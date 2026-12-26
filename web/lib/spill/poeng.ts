// Investorpoeng (0–1000), kalibrering og nivåer. Rene funksjoner.
import type { Stat } from "./motor";

export type Anslag = { p: number; outcome: boolean; kilde: "kort" | "tidsmaskin" };

/** Brier-poeng: snittet av (sannsynlighet − utfall)². 0 er perfekt, 0,25 er å si 50 % hver gang. */
export const brier = (a: { p: number; outcome: boolean }[]) => (a.length ? a.reduce((s, x) => s + (x.p / 100 - (x.outcome ? 1 : 0)) ** 2, 0) / a.length : null);

export type Boks = { lo: number; hi: number; n: number; p: number; hit: number };
/** Kalibrering: grupperer anslagene og sammenligner hva du sa med hva som skjedde. */
export function kalibrering(a: { p: number; outcome: boolean }[]): Boks[] {
  const b = [[0, 20], [20, 40], [40, 60], [60, 80], [80, 101]];
  return b.map(([lo, hi]) => {
    const x = a.filter((y) => y.p >= lo && y.p < hi);
    return { lo, hi: Math.min(100, hi), n: x.length, p: x.length ? x.reduce((s, y) => s + y.p, 0) / x.length : (lo + Math.min(100, hi)) / 2, hit: x.length ? (x.filter((y) => y.outcome).length / x.length) * 100 : 0 };
  });
}

// Normalfordelingens kumulative funksjon (Abramowitz og Stegun)
export function phi(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - p : p;
}
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export type Trekk = { tekst: string; poeng: number };
export type Poeng = {
  total: number;
  meravkastning: { poeng: number; maks: 300; tekst: string };
  kort: { poeng: number; maks: 300; tekst: string };
  treff: { poeng: number; maks: 200; tekst: string };
  disiplin: { poeng: number; maks: 200; tekst: string; trekk: Trekk[] };
};

const f1 = (v: number) => v.toFixed(1).replace(".", ",").replace("-", "−");

export function poeng(p: { stat: Stat; kortpoeng: number[]; oppdrag: number; anslag: { p: number; outcome: boolean }[]; trekk: Trekk[] }): Poeng {
  // 1) Risikojustert meravkastning. 7,5 prosentpoeng er omtrent ett standardavvik på et kvartal for en portefølje med få aksjer.
  const ddStraff = Math.max(0, Math.abs(p.stat.dd) - Math.abs(p.stat.ddIdx)) * 0.5;
  const w = Math.min(1, p.stat.n / 63);
  let mer = 150, merT = "For få handelsdager til å si noe ennå. Du står på midten.";
  if (p.stat.n >= 10) {
    mer = 300 * (0.5 + w * (phi((p.stat.alpha - ddStraff) / 7.5) - 0.5));
    merT = `${f1(p.stat.alpha)} prosentpoeng risikojustert${ddStraff > 0.05 ? `, minus ${f1(ddStraff)} for større fall enn indeksen` : ""}.`;
  }
  // 2) Kvaliteten på kjøpskortene, pluss oppdrag
  const snitt = p.kortpoeng.length ? p.kortpoeng.reduce((a, b) => a + b, 0) / p.kortpoeng.length : 0;
  const kort = Math.min(300, snitt * 27 + Math.min(10, p.oppdrag) * 3);
  const kortT = p.kortpoeng.length ? `Snitt ${f1(snitt)} av 10 på ${p.kortpoeng.length} kort${p.oppdrag ? `, og ${p.oppdrag} oppdrag` : ""}.` : p.oppdrag ? `${p.oppdrag} oppdrag, men ingen leverte kort ennå.` : "Ingen leverte kort ennå.";
  // 3) Treffsikkerhet. Alltid 50 % gir 100 poeng.
  const b = brier(p.anslag);
  let treff = 100, treffT = "Ingen anslag er avgjort ennå. Du står på midten.";
  if (b !== null) {
    treff = clamp(100 + Math.min(1, p.anslag.length / 10) * ((0.25 - b) / 0.15) * 100, 0, 200);
    treffT = `Brier ${b.toFixed(3).replace(".", ",")} på ${p.anslag.length} anslag (0,25 er å si 50 % hver gang).`;
  }
  // 4) Disiplin starter på 200 og trekkes når du bryter dine egne regler
  const sum = p.trekk.reduce((s, t) => s + t.poeng, 0);
  const dis = clamp(200 - sum, 0, 200);
  const r = Math.round;
  return {
    total: r(mer) + r(kort) + r(treff) + r(dis),
    meravkastning: { poeng: r(mer), maks: 300, tekst: merT },
    kort: { poeng: r(kort), maks: 300, tekst: kortT },
    treff: { poeng: r(treff), maks: 200, tekst: treffT },
    disiplin: { poeng: r(dis), maks: 200, tekst: p.trekk.length ? `${p.trekk.length} trekk denne sesongen.` : "Ingen brudd på reglene dine.", trekk: p.trekk },
  };
}

export type Rute = "ferdighet" | "uflaks" | "flaks" | "fortjent";
export const RUTER: Record<Rute, { navn: string; tekst: string }> = {
  ferdighet: { navn: "God beslutning, godt utfall", tekst: "Analysen var solid, og utfallet ble godt av grunnene du skrev. Gjør mer av det samme." },
  uflaks: { navn: "God beslutning, dårlig utfall", tekst: "Analysen var solid, men utfallet ble dårlig. Ikke bytt metode på grunn av ett utfall." },
  flaks: { navn: "Svak beslutning, godt utfall", tekst: "Utfallet ble godt, men analysen hadde hull eller grunnene var feil. Dette er den farligste ruta, fordi flaks ligner på ferdighet." },
  fortjent: { navn: "Svak beslutning, dårlig utfall", tekst: "Analysen hadde hull, og utfallet ble dårlig. Her er det mest å lære." },
};
export const rute = (god: boolean, slo: boolean): Rute => (god ? (slo ? "ferdighet" : "uflaks") : slo ? "flaks" : "fortjent");

// ---------- Nivåer ----------
export type Krav = { tekst: string; ok: boolean; na: string };
export type Niva = { n: number; navn: string; gir: string; bygget: boolean; krav: Krav[] };

export function nivaer(p: { bestatt: Set<string>; rekkefolge: string[]; fasitkort: number; brier: number | null; nAnslag: number; sesongerOver: number }): { niva: number; liste: Niva[] } {
  const til = (id: string) => p.rekkefolge.slice(0, p.rekkefolge.indexOf(id) + 1);
  const kurs = (id: string, navn: string): Krav => {
    const ids = til(id), n = ids.filter((x) => p.bestatt.has(x)).length;
    return { tekst: navn, ok: ids.length > 0 && n === ids.length, na: `${n} av ${ids.length}` };
  };
  const liste: Niva[] = [
    { n: 1, navn: "Lærling", gir: "De 25 mest omsatte aksjene på Oslo Børs utenom sykliske bransjer, markeds- og limitordre", bygget: true, krav: [] },
    { n: 2, navn: "Analytiker", gir: "Hele Oslo Børs, også laks, olje og shipping, og den utvidede DCF-modellen", bygget: true,
      krav: [kurs("15", "Kurskapittel 1–15 bestått"), { tekst: "10 kjøpskort med besvart fasit-runde", ok: p.fasitkort >= 10, na: `${p.fasitkort} av 10` }] },
    { n: 3, navn: "Forvalter", gir: "Aksjer i USA og Europa, med valuta", bygget: false,
      krav: [kurs("24", "Kurskapittel 1–24 bestått"), { tekst: "Brier under 0,22 på minst 10 anslag", ok: p.nAnslag >= 10 && p.brier !== null && p.brier < 0.22, na: p.brier === null ? "ingen anslag avgjort" : `${p.brier.toFixed(3).replace(".", ",")} på ${p.nAnslag}` }] },
    { n: 4, navn: "Profesjonell", gir: "Short og belåning med margin call", bygget: false,
      krav: [kurs(p.rekkefolge.at(-1) ?? "27", "Hele kurset bestått"), { tekst: "To sesonger over OSEBX", ok: p.sesongerOver >= 2, na: `${p.sesongerOver} av 2` }] },
  ];
  let niva = 1;
  for (const l of liste.slice(1)) { if (l.krav.every((k) => k.ok)) niva = l.n; else break; }
  return { niva, liste };
}
