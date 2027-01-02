// Viser cellene i tabellene, og gjør en tabell om til CSV eller tekst.
import type { Celle, Kol, Rad, Svar } from "./typer";

const minne = new Map<string, Intl.NumberFormat>();
const nf = (d: number, min = d) => { const k = `${d}|${min}`; let f = minne.get(k); if (!f) minne.set(k, (f = new Intl.NumberFormat("nb-NO", { minimumFractionDigits: min, maximumFractionDigits: d }))); return f; };
export const tall = (v: number, d = 1) => nf(d).format(v).replace("-", "−");
export const medFortegn = (v: number, d = 1) => { const t = nf(d).format(Math.abs(v)); return `${Number(Math.abs(v).toFixed(d)) === 0 ? "" : v > 0 ? "+" : "−"}${t} %`; };
const dato = (x: string) => { const [y, m, d] = x.slice(0, 10).split("-"); return y === String(new Date().getFullYear()) ? new Date(`${x.slice(0, 10)}T12:00:00Z`).toLocaleDateString("nb-NO", { day: "numeric", month: "short", timeZone: "UTC" }) : `${d}.${m}.${y.slice(2)}`; };
export const klokke = (x: string) => {
  const t = new Date(x), sone = { timeZone: "Europe/Oslo" } as const, d = (y: Date) => y.toLocaleDateString("sv-SE", sone);
  const kl = t.toLocaleTimeString("nb-NO", { ...sone, hour: "2-digit", minute: "2-digit" });
  return d(t) === d(new Date()) ? kl : `${t.toLocaleDateString("nb-NO", { ...sone, day: "numeric", month: "short" })} ${kl}`;
};
/** Bare dato når tidspunktet ikke er kjent */
export const naar = (x: string) => (x.length <= 10 ? dato(x) : klokke(x));

export function celle(r: Rad, k: Kol): string {
  const v = r[k.k] as Celle | undefined;
  if (v === null || v === undefined || v === "") return "–";
  if (typeof v === "string") return k.f === "dato" ? dato(v) : k.f === "tid" ? naar(v) : v;
  if (typeof v !== "number") return "";
  if (!Number.isFinite(v)) return "–";
  switch (k.f) {
    case "kurs": return tall(v, r._d ?? 2);
    case "pst": return medFortegn(v, k.d ?? 1);
    case "pros": return `${tall(v, k.d ?? 1)} %`;
    case "tall": return tall(v, k.d ?? r._d ?? 1);
    default: return String(v);
  }
}
export const hoyre = (k: Kol) => !!k.h || !!k.f && ["kurs", "pst", "pros", "tall"].includes(k.f);

/** Semikolon og desimalkomma, så Excel på norsk åpner filen riktig. */
export function csv(s: Svar): string {
  const q = (x: string) => (/[";\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const kol = s.kol.filter((k) => k.f !== "graf");
  const c = (r: Rad, k: Kol) => {
    const v = r[k.k] as Celle | undefined;
    if (v === null || v === undefined) return "";
    if (typeof v === "number") return String(Number(v.toFixed(6))).replace(".", ",");
    // Et regneark kan tolke tekst som starter slik, som en formel
    return q(/^[=+\-@]/.test(String(v)) ? `'${v}` : String(v));
  };
  const hode = kol.map((k) => q(k.navn + (k.f === "pst" || k.f === "pros" ? " (%)" : ""))).join(";");
  return `\ufeff${[hode, ...s.rader.map((r) => kol.map((k) => c(r, k)).join(";"))].join("\r\n")}\r\n`;
}
type Ekstra = { tekst?: string | null; ingress?: string; fakta?: string[]; pris?: number | null; endring?: number | null; valuta?: string; siste?: { navn: string; enhet: string; naa?: [string, number] | null }[] };
/** Panelet som ren tekst, til analytikeren og til å lime inn i Claude. */
export function somTekst(s: Svar, maks = 5800): string {
  const e = (s.ekstra ?? {}) as Ekstra, ut: string[] = [`${s.tittel}${s.fane ? ` (${s.faner?.find((f) => f.id === s.fane)?.navn ?? s.fane})` : ""}`];
  if (typeof e.pris === "number") ut.push(`Kurs ${tall(e.pris, 2)} ${e.valuta ?? ""}${typeof e.endring === "number" ? `, ${medFortegn(e.endring, 2)} siste dag` : ""}`);
  if (e.fakta?.length) ut.push(e.fakta.join(", "));
  if (e.ingress) ut.push(e.ingress);
  if (e.tekst) ut.push(e.tekst.slice(0, 3000));
  for (const x of e.siste ?? []) if (x.naa) ut.push(`${x.navn}: ${tall(x.naa[1], 1)} ${x.enhet} (${x.naa[0]})`);
  const kol = s.kol.filter((k) => k.f !== "graf");
  if (s.rader.length) ut.push(kol.map((k) => k.navn).join(" | "));
  let n = ut.join("\n").length, i = 0;
  for (; i < s.rader.length; i++) { const l = kol.map((k) => celle(s.rader[i], k)).join(" | "); if (n + l.length > maks - 250) break; ut.push(l); n += l.length + 1; }
  if (i < s.rader.length) ut.push(`(${s.rader.length - i} rader til er ikke tatt med)`);
  if (s.merk) ut.push(`Merk: ${s.merk}`);
  ut.push(`Kilde: ${s.kilde || "Terminal FC"}${s.hentet ? `, ${naar(s.hentet)}` : ""}`);
  return ut.join("\n").slice(0, maks);
}
export const filnavn = (s: Svar) => `${s.tittel.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 50) || "tall"}-${new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Oslo" })}.csv`;
