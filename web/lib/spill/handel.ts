// Legger inn, sjekker og avbryter ordre. Reglene gjelder på serveren, så skjemaet i nettleseren bare er en hjelp.
import { INDEKS, type Kort, num, type OrdreRad, type Row, sdb, tick } from "./base";
import { addDays, dayDiff, fillPrice, isOpen, osloDay } from "./motor";
import { ANSLAG_DAGER, KORTFORSOK, kurtasje, LIMIT_DAGER, maksOrdre, MAKS_VEKT, spreadPct } from "./regler";
import { fyll, type Tilstand } from "./tilstand";

export type Forslag = { symbol: string; side: "kjøp" | "salg"; type: "marked" | "limit"; qty: number; limit?: number | null; kortId?: number | null; grunn?: string; notat?: string };
export type Prov = { feil: string[]; brudd: string[]; pris: number; belop: number; kurtasje: number; spread: number; vektEtter: number; apen: boolean; maksAntall: number };
export const KORT_GYLDIG = 30; // dager

/** Et kort kan brukes til kjøp når det er levert, ikke eldre enn 30 dager og ikke brukt før. Etter en «kjøp mer»-vurdering kan det brukes én gang til. */
export function kortKanBrukes(t: Tilstand, k: Kort | undefined): string | null {
  if (!k) return "Du må levere et kjøpskort på aksjen før du kan kjøpe.";
  if (k.status === "utkast") return "Kjøpskortet er ikke levert ennå.";
  if (k.status === "stå over") return "Du valgte å stå over på dette kortet. Lag et nytt hvis du har ombestemt deg.";
  if (k.status === "levert") return k.levert && dayDiff(osloDay(k.levert), t.today) > KORT_GYLDIG ? "Kortet er over 30 dager gammelt. Lag et nytt, for tallene kan ha endret seg." : null;
  // Ordren gikk aldri gjennom (utløpt eller avvist): kortet kan brukes igjen
  if (!t.handler.some((h) => h.kort_id === k.id) && !t.ordre.some((o) => o.kort_id === k.id && o.status === "venter")) return k.levert && dayDiff(osloDay(k.levert), t.today) > KORT_GYLDIG ? "Kortet er over 30 dager gammelt. Lag et nytt, for tallene kan ha endret seg." : null;
  const mer = t.vurderinger.find((v) => v.symbol === k.symbol && v.svar?.valg === "mer" && v.svart && dayDiff(osloDay(v.svart), t.today) <= 7);
  const brukt = mer && t.ordre.some((o) => o.symbol === k.symbol && o.side === "kjøp" && o.placedAt > mer.svart! && o.status !== "kansellert" && o.status !== "avvist");
  return mer && !brukt ? null : "Kortet er alt brukt. For å kjøpe mer må du svare «kjøp mer» i en vurdering, eller lage et nytt kort.";
}

export function prov(t: Tilstand, f: Forslag): Prov {
  const feil: string[] = [], brudd: string[] = [];
  const a = t.aksjer[f.symbol], k = t.kurser[f.symbol];
  const qty = Math.floor(f.qty || 0), kjop = f.side === "kjøp";
  const spread = spreadPct(a?.turnover);
  const ref = f.type === "limit" && f.limit ? f.limit : k?.price ?? 0;
  const pris = f.type === "limit" && f.limit ? f.limit : fillPrice(f.side, "marked", ref, spread, null);
  const belop = qty * pris, fee = qty > 0 ? kurtasje(belop) : 0;
  const pos = t.konto.positions.find((p) => p.symbol === f.symbol);
  const venterSalg = t.ordre.filter((o) => o.status === "venter" && o.symbol === f.symbol && o.side === "salg").reduce((s, o) => s + o.qty, 0);
  const venterKjop = t.ordre.filter((o) => o.status === "venter" && o.symbol === f.symbol && o.side === "kjøp").reduce((s, o) => s + o.qty * (o.limit ?? o.est ?? 0), 0);
  const vektEtter = t.konto.nav ? (((pos?.value ?? 0) + venterKjop + (kjop ? belop : -belop)) / t.konto.nav) * 100 : 0;
  const ledig = t.konto.cash - t.reservert;
  const maksLik = maksOrdre(a?.turnover);
  const maksKjop = Math.min(
    Math.max(0, ledig - kurtasje(ledig)) / (pris || 1),
    Math.max(0, (t.konto.nav * MAKS_VEKT) / 100 - (pos?.value ?? 0) - venterKjop) / (pris || 1),
    maksLik ? maksLik / (pris || 1) : Infinity,
  );
  const maksAntall = Math.max(0, Math.floor(kjop ? maksKjop : Math.min((pos?.qty ?? 0) - venterSalg + 1e-6, maksLik ? maksLik / (pris || 1) : Infinity)));
  const r = (over: Omit<Prov, "feil" | "brudd">) => ({ feil, brudd, ...over });
  const ut = { pris, belop, kurtasje: fee, spread, vektEtter, apen: isOpen(t.now, k?.time ?? null), maksAntall };

  if (!a || !k || !(k.price > 0)) { feil.push("Aksjen mangler kurs akkurat nå."); return r(ut); }
  if (qty < 1) feil.push("Skriv inn hvor mange aksjer.");
  if (f.type === "limit" && !(f.limit && f.limit > 0)) feil.push("Skriv inn limitkursen.");
  if (f.type === "limit" && f.limit && (f.limit > k.price * 2 || f.limit < k.price * 0.4)) feil.push("Limitkursen er for langt unna dagens kurs.");
  if (maksLik && belop > maksLik * 1.001) feil.push(`Ordren er for stor for denne aksjen. Høyst ${kr(maksLik)} (5 % av normal dagsomsetning).`);
  if (kjop) {
    if (!t.aktiv) feil.push("Du må starte en sesong før du kan kjøpe.");
    if (!a.active) feil.push("Aksjen er ikke lenger med i spillet.");
    const kort = t.kort.find((x) => x.id === f.kortId && x.symbol === f.symbol);
    // Har du alt et kort på aksjen eller eier den, låses du ikke ute når nivåene settes på nytt
    if (a.tier > 1 && t.niva < 2 && !pos && !kort) feil.push("Aksjen låses opp på nivå 2.");
    const kf = kortKanBrukes(t, kort);
    if (kf) feil.push(kf);
    if (belop + fee > ledig) feil.push(`Du har ${kr(Math.max(0, ledig))} ledig, men ordren koster ${kr(belop + fee)}.`);
    if (vektEtter > MAKS_VEKT + 0.05) feil.push(`Posisjonen blir ${pst(vektEtter)} av kontoen. Grensen er ${MAKS_VEKT} %.`);
    if (t.ordre.some((o) => o.status === "venter" && o.symbol === f.symbol && o.side === "kjøp")) feil.push("Du har alt en kjøpsordre som venter i denne aksjen.");
    if (t.sesong) {
      const g = t.sesong.regler, mnd = t.today.slice(0, 7);
      const n = t.ordre.filter((o) => o.side === "kjøp" && osloDay(o.placedAt).slice(0, 7) === mnd && o.status !== "avvist" && o.status !== "kansellert").length;
      if (n + 1 > g.maksKjopPerMnd) brudd.push(`Kjøp nummer ${n + 1} denne måneden. Regelen din er høyst ${g.maksKjopPerMnd}`);
      if (vektEtter > g.maksVekt + 0.05) brudd.push(`Posisjonen blir ${pst(vektEtter)} av kontoen. Regelen din er høyst ${g.maksVekt} %`);
      const m = kort?.snap?.verdi ? (1 - pris / kort.snap.verdi) * 100 : null;
      if (kort?.snap && (m === null || m < g.minMargin)) brudd.push(`Sikkerhetsmarginen er ${m === null ? "ukjent" : pst(m)}. Regelen din er minst ${g.minMargin} %`);
    }
  } else {
    const eier = Math.floor((pos?.qty ?? 0) + 1e-6) - venterSalg;
    if (qty > eier) feil.push(eier > 0 ? `Du kan selge høyst ${eier} aksjer.` : "Du eier ikke aksjen.");
    if (!f.grunn) feil.push("Velg hvorfor du selger.");
    if ((f.notat ?? "").trim().length < 20) feil.push("Skriv én setning om hvorfor du selger (minst 20 tegn).");
    if (pos && dayDiff(pos.since, t.today) < 30 && f.grunn && !["tese", "verdi"].includes(f.grunn)) brudd.push("Solgt innen 30 dager uten at tesen var brutt eller verdien nådd");
  }
  return r(ut);
}
const kr = (v: number) => `${new Intl.NumberFormat("nb-NO", { maximumFractionDigits: 0 }).format(v)} kr`;
const pst = (v: number) => `${v.toFixed(1).replace(".", ",").replace("-", "−")} %`;

export async function leggInn(t: Tilstand & { L: Parameters<typeof fyll>[0] }, f: Forslag, godtaBrudd: boolean): Promise<{ feil?: string[]; brudd?: string[]; id?: number; fylt?: boolean }> {
  const p = prov(t, f);
  if (p.feil.length) return { feil: p.feil };
  if (p.brudd.length && !godtaBrudd) return { brudd: p.brudd };
  const q = await sdb();
  const now = t.now.toISOString();
  const kort = f.side === "kjøp" ? t.kort.find((k) => k.id === f.kortId)! : t.kort.find((k) => k.symbol === f.symbol && k.status === "handlet") ?? null;
  const exp = f.type === "limit" ? addDays(t.today, LIMIT_DAGER) : null;
  const [r] = (await q`INSERT INTO spill_ordre (kort_id, symbol, side, type, qty, limit_price, placed_at, expires, est, grunn, notat, brudd)
    VALUES (${kort?.id ?? null}, ${f.symbol}, ${f.side}, ${f.type}, ${Math.floor(f.qty)}, ${f.type === "limit" ? f.limit! : null}, ${now}, ${exp}, ${p.pris}, ${f.grunn ?? null}, ${(f.notat ?? "").trim().slice(0, 1000) || null}, ${JSON.stringify(p.brudd)}::jsonb) RETURNING id`) as Row[];
  const id = Number(r.id);
  if (f.side === "kjøp" && kort && kort.status === "levert") await avgjor(t, kort, "handlet");
  // Børsen er åpen og kursen fersk: ordren går med en gang
  const k = t.kurser[f.symbol];
  if (p.apen) {
    const o: OrdreRad = { id, kort_id: kort?.id ?? null, symbol: f.symbol, side: f.side, type: f.type, qty: Math.floor(f.qty), limit: f.type === "limit" ? f.limit! : null, status: "venter", placedAt: now, expires: exp, est: p.pris, grunn: null, notat: null, brudd: [], melding: null };
    const treff = f.type === "marked" || (f.side === "kjøp" ? k.price <= f.limit! : k.price >= f.limit!);
    if (treff) return { id, fylt: await fyll(t.L, o, { ts: now, day: t.today, ref: k.price, price: fillPrice(f.side, f.type, k.price, p.spread, o.limit) }) };
  }
  return { id, fylt: false };
}

/** Låser kortet når du har bestemt deg (kjøp eller stå over), og lager anslagene som skal måles senere. */
export async function avgjor(t: Tilstand, k: Kort, status: "handlet" | "stå over") {
  const q = await sdb();
  const kurs = t.kurser[k.symbol]?.price, ix = t.kurser[INDEKS]?.price ?? t.index.c.at(-1);
  if (!kurs || !ix) throw new Error("Mangler kurs på aksjen eller indeksen.");
  await q`UPDATE spill_kort SET status = ${status}, avgjort_at = ${t.now.toISOString()}, avgjort_day = ${t.today}, kurs = ${kurs}, indeks = ${ix}, updated_at = now() WHERE id = ${k.id} AND status = 'levert'`;
  for (const [d, p] of [[ANSLAG_DAGER[0], k.data.p91], [ANSLAG_DAGER[1], k.data.p365]] as const) {
    if (!p) continue;
    await q`INSERT INTO spill_anslag (kort_id, symbol, dager, p, start_day, end_day, kurs, indeks) VALUES (${k.id}, ${k.symbol}, ${d}, ${p}, ${t.today}, ${addDays(t.today, d)}, ${kurs}, ${ix}) ON CONFLICT (kort_id, dager) DO NOTHING`;
  }
}

export async function avbryt(t: Tilstand, id: number): Promise<boolean> {
  const q = await sdb();
  const r = (await q`UPDATE spill_ordre SET status = 'kansellert', melding = 'Avbrutt av deg.', done_at = ${t.now.toISOString()} WHERE id = ${id} AND status = 'venter' RETURNING id, kort_id, side`) as Row[];
  if (r[0]?.side === "kjøp" && num(r[0].kort_id)) {
    // Ble aldri noe kjøp av kortet: det går tilbake til levert, og anslagene slettes, så du kan bestemme deg på nytt
    const kid = num(r[0].kort_id)!;
    if (!t.handler.some((h) => h.kort_id === kid)) {
      await q`UPDATE spill_kort SET status = 'levert', avgjort_at = NULL, avgjort_day = NULL, kurs = NULL, indeks = NULL WHERE id = ${kid}`;
      await q`DELETE FROM spill_anslag WHERE kort_id = ${kid} AND utfall IS NULL`;
    }
  }
  return r.length > 0;
}
export const FORSOK = KORTFORSOK;
export { tick };
