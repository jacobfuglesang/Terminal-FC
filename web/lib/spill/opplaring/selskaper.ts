// De oppdiktede selskapene i opplæringen. Ingen av dem finnes. Fjellvik er det samme selskapet som i kurskapittel 24.
// Alle beløp i millioner kroner, unntatt tall per aksje. Tekstene regner ut svarene sine herfra, så ingenting kan komme i utakt.
const div = (a: number, b: number, d = 1) => Math.round((a / b) * 100 * 10 ** d) / 10 ** d;

const fj = { navn: "Fjellvik Industri", kurs: 150, aksjer: 100, omsetning: 10000, omsHist: [8400, 8900, 9450, 10000], ebit: 1200, avskr: 400, rente: 138, resultat: 829, epsHist: [7.0, 7.45, 7.9, 8.29], utbytte: 4.3, capex: 700, deltaAk: 100, gjeld: 2500, egenkapital: 5500, kontanter: 1500, kapital: 8000, eiendeler: 9800, fordringer: [1700, 1990], lager: [1500, 1560], leverandor: [1150, 1400], omlop: 5200, kortsiktig: 1800 };
export const FJ = {
  ...fj, eps: 8.29, ebitda: fj.ebit + fj.avskr, cfo: fj.resultat + fj.avskr - fj.deltaAk, fcf: fj.resultat + fj.avskr - fj.deltaAk - fj.capex, justertFcf: fj.resultat - fj.deltaAk,
  pe: Math.round((fj.kurs / 8.29) * 10) / 10, dy: div(fj.utbytte, fj.kurs), vekst: 6.0, epsVekst: 5.8, margin: 12, roic: div(fj.ebit * 0.78, fj.kapital), fcfm: div(429, fj.omsetning), konv: div(429, fj.resultat, 0), de: div(fj.gjeld, fj.egenkapital, 0), netto: fj.gjeld - fj.kontanter,
  roicHist: [12.6, 12.3, 12.0, 11.7], analytiker: 9,
};
const nv = { navn: "Nordvarde Programvare", kurs: 170, aksjer: 50, omsetning: 2000, omsHist: [1420, 1590, 1780, 2000], ebit: 560, avskr: 50, resultat: 440, epsHist: [6.1, 6.85, 7.75, 8.8], utbytte: 3.3, capex: 60, deltaAk: -30, gjeld: 150, egenkapital: 1750, kontanter: 900, kapital: 1900 };
export const NV = {
  ...nv, eps: 8.8, cfo: nv.resultat + nv.avskr - nv.deltaAk, fcf: nv.resultat + nv.avskr - nv.deltaAk - nv.capex, pe: 19.3, dy: div(nv.utbytte, nv.kurs), vekst: 12.1, epsVekst: 13, margin: 28, roic: div(nv.ebit * 0.78, nv.kapital), fcfm: div(460, nv.omsetning), konv: div(460, nv.resultat, 0), de: div(nv.gjeld, nv.egenkapital, 0), analytiker: 15,
};
/** Konkurrentene, bare til sammenligning. */
export const KV = { navn: "Kvernsund Teknikk", kurs: 40, pe: 13.5, evebitda: 7.4, ebitm: 9.0, roic: 9.2, omsv: 2.1, ngebitda: 2.1 };
export const TG = { navn: "Tallgard Data", kurs: 95, pe: 16.0, evebitda: 10.2, ebitm: 19.0, roic: 14.1, omsv: 6.5, ngebitda: 1.4 };
/** Sagavik Sparebank, i rekken om banker. */
const sb = { navn: "Sagavik Sparebank", kurs: 132, aksjer: 60, bvps: 120, egenkapital: 7200, eiendeler: 80000, renteinnt: 1700, gebyr: 400, kostnader: 820, tap: 100, utlaan: 64000, utlaanFjor: 60000 };
const sbFor = sb.renteinnt + sb.gebyr - sb.kostnader - sb.tap;
export const SB = { ...sb, forSkatt: sbFor, resultat: Math.round(sbFor * 0.75), eps: Math.round(((sbFor * 0.75) / sb.aksjer) * 100) / 100, roe: div(sbFor * 0.75, sb.egenkapital), ekandel: div(sb.egenkapital, sb.eiendeler), pb: Math.round((sb.kurs / sb.bvps) * 100) / 100, kostnadsprosent: div(sb.kostnader, sb.renteinnt + sb.gebyr, 0), tapsprosent: div(sb.tap, sb.utlaan, 2), vekst: div(sb.utlaan - sb.utlaanFjor, sb.utlaanFjor) };

/** Tall på norsk: 1 234,5 */
export const no = (v: number, d = 0) => v.toFixed(d).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d)(?=(,|$)))/g, "\u00a0").replace("-", "−");
export const pr = (v: number, d = 1) => `${no(v, d)}\u00a0%`;
