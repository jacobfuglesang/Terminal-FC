// Leser hele spillet fra databasen, gjør opp det som har skjedd siden sist, og regner ut kontoen og poengene.
// Alt gjøres når du åpner en side. Det trengs derfor ingen egen jobb som kjører i bakgrunnen for kontoen din.
import { redirect } from "next/navigation";
import { cache } from "react";
import { course, progress } from "@/lib/kurs";
import { authed } from "@/lib/notes";
import { type Aksje, aksjeRad, type AnslagRad, type HandelRad, INDEKS, iso, json, type Kort, kortRad, type Kurs, kursRad, num, type OrdreRad, type Row, sdb, type Sesong, type SesongResultat, tick, type TmRad, type Utfall, type Vurdering } from "./base";
import { addDays, closeAt, type Dag, dayDiff, type Handel, type Hendelse, isOpen, type Konto, osloDay, type Serie, simulate, splitFactor, type Stat, stats, type Tick, type Bar, totalReturn, tryFill } from "./motor";
import { sjekkOppdrag } from "./oppdrag";
import { lesTilgang, slippInn } from "./opplaring/lager";
import { brier, type Niva, nivaer, type Poeng, poeng, rute, type Trekk } from "./poeng";
import { ANSLAG_DAGER, FASIT_DAGER, GOD_BESLUTNING, KURSFALL_PCT, kurtasje, RENTE_FRADRAG, type SesongRegler, spreadPct, STANDARD_REGLER, VURDER_FRIST } from "./regler";

export type Tilstand = {
  now: Date; today: string; startDag: string | null; cash0: number; sesong: Sesong | null; sesonger: Sesong[]; aktiv: boolean;
  aksjer: Record<string, Aksje>; kurser: Record<string, Kurs>; closes: Record<string, Serie>; actions: Hendelse[]; index: Serie;
  konto: Konto; dager: Dag[]; stat: Stat; statTotal: Stat; handler: HandelRad[]; ordre: OrdreRad[]; kort: Kort[]; anslag: AnslagRad[]; vurderinger: Vurdering[];
  tm: TmRad[]; oppdrag: { id: string; done: string; detalj: string | null }[]; poeng: Poeng; niva: number; nivaer: Niva[]; styringsrente: number; reservert: number; apen: boolean; bestatt: number; kapitler: number;
};

const TOM: Serie = { d: [], c: [] };

async function les(now: Date) {
  const q = await sdb();
  const today = osloDay(now);
  const [konto, sesong, kort, ordre, handler, anslag, vurd, tm, opp, aksjer, kurser, rates] = (await Promise.all([
    q`SELECT start_day::text AS start_day, cash0 FROM spill_konto`,
    q`SELECT nr, start_day::text AS start_day, end_day::text AS end_day, regler, brev, resultat, avsluttet FROM spill_sesong ORDER BY nr`,
    q`SELECT *, avgjort_day::text AS avgjort_dag FROM spill_kort ORDER BY id DESC`,
    q`SELECT *, expires::text AS exp FROM spill_ordre ORDER BY id DESC`,
    q`SELECT *, day::text AS dag FROM spill_handler ORDER BY day, id`,
    q`SELECT *, start_day::text AS s, end_day::text AS e, avgjort::text AS a FROM spill_anslag ORDER BY end_day`,
    q`SELECT *, opened::text AS o, due::text AS f FROM spill_vurdering ORDER BY opened, id`,
    q`SELECT * FROM spill_tm ORDER BY svart_at`,
    q`SELECT * FROM spill_oppdrag ORDER BY done_at`,
    q`SELECT * FROM spill_stocks`,
    q`SELECT * FROM spill_quotes`,
    q`SELECT day::text AS day, rate FROM (SELECT day, rate, lag(rate) OVER (ORDER BY day) AS p FROM spill_rates) r WHERE p IS NULL OR p <> rate ORDER BY day`,
  ])) as Row[][];
  const start = konto[0] ? String(konto[0].start_day) : null;
  const syms = [...new Set([INDEKS, ...handler.map((h) => String(h.symbol)), ...ordre.filter((o) => o.status === "venter").map((o) => String(o.symbol)), ...kort.filter((k) => k.status !== "utkast").map((k) => String(k.symbol))])];
  const fra = addDays(start ?? today, -400);
  const [dag, act] = (await Promise.all([
    q`SELECT symbol, array_agg(day::text ORDER BY day) AS d, array_agg(close ORDER BY day) AS c FROM spill_daily WHERE symbol = ANY(${syms}) AND day >= ${fra} GROUP BY symbol`,
    q`SELECT symbol, day::text AS day, kind, value FROM spill_actions WHERE symbol = ANY(${syms}) AND day >= ${fra} ORDER BY day`,
  ])) as Row[][];
  const closes: Record<string, Serie> = {};
  for (const r of dag) closes[String(r.symbol)] = { d: r.d as string[], c: (r.c as unknown[]).map(Number) };
  return {
    now, today, start, cash0: num(konto[0]?.cash0) ?? 0,
    sesonger: sesong.map((r) => ({ nr: Number(r.nr), start: String(r.start_day), slutt: String(r.end_day), regler: { ...STANDARD_REGLER, ...json<Partial<SesongRegler>>(r.regler, {}) }, brev: r.brev ? String(r.brev) : null, resultat: json<SesongResultat | null>(r.resultat, null), avsluttet: iso(r.avsluttet) }) as Sesong),
    kort: kort.map(kortRad),
    ordre: ordre.map((r) => ({ id: Number(r.id), kort_id: num(r.kort_id), symbol: String(r.symbol), side: r.side, type: r.type, qty: Number(r.qty), limit: num(r.limit_price), status: r.status, placedAt: iso(r.placed_at), expires: r.exp ? String(r.exp) : null, est: num(r.est), grunn: r.grunn, notat: r.notat, brudd: json<string[]>(r.brudd, []), melding: r.melding }) as OrdreRad),
    handler: handler.map((r) => ({ id: Number(r.id), ordre_id: Number(r.ordre_id), kort_id: num(r.kort_id), symbol: String(r.symbol), side: r.side, day: String(r.dag), ts: iso(r.ts), qty: Number(r.qty), price: Number(r.price), ref: num(r.ref), fee: Number(r.fee) }) as HandelRad),
    anslag: anslag.map((r) => ({ id: Number(r.id), kort_id: Number(r.kort_id), symbol: String(r.symbol), dager: Number(r.dager), p: Number(r.p), start: String(r.s), slutt: String(r.e), kurs: Number(r.kurs), indeks: Number(r.indeks), utfall: r.utfall === null || r.utfall === undefined ? null : !!r.utfall, ret: num(r.ret), idx: num(r.idx), avgjort: r.a ? String(r.a) : null }) as AnslagRad),
    vurderinger: vurd.map((r) => ({ id: Number(r.id), nokkel: String(r.nokkel), type: r.type, symbol: String(r.symbol), kort_id: num(r.kort_id), dager: num(r.dager), tittel: String(r.tittel), lenke: r.lenke ? String(r.lenke) : null, opened: String(r.o), due: String(r.f), svart: iso(r.svart_at), svar: json<Record<string, string> | null>(r.svar, null), utfall: json<Utfall | null>(r.utfall, null) }) as Vurdering),
    tm: tm.map((r) => ({ id: String(r.id), svar: json<Record<string, unknown>>(r.svar, {}), poeng: Number(r.poeng), p: Number(r.p), utfall: !!r.utfall, svart: iso(r.svart_at) }) as TmRad),
    oppdrag: opp.map((r) => ({ id: String(r.id), done: iso(r.done_at) ?? "", detalj: r.detalj ? String(r.detalj) : null })),
    aksjer: Object.fromEntries(aksjer.map((r) => [String(r.symbol), aksjeRad(r)])) as Record<string, Aksje>,
    kurser: Object.fromEntries(kurser.map((r) => [String(r.symbol), kursRad(r)])) as Record<string, Kurs>,
    rates: rates.map((r) => ({ day: String(r.day), rate: Number(r.rate) })),
    closes, actions: act.map((r) => ({ symbol: String(r.symbol), day: String(r.day), kind: r.kind, value: Number(r.value) }) as Hendelse), index: closes[INDEKS] ?? TOM,
  };
}
type Lest = Awaited<ReturnType<typeof les>>;

const somHandel = (h: HandelRad[]): Handel[] => h.map((x) => ({ id: x.id, symbol: x.symbol, side: x.side, day: x.day, qty: x.qty, price: x.price, fee: x.fee }));
const kjor = (L: Lest, until?: string): Konto =>
  simulate({ start: L.start ?? L.today, cash0: L.cash0, trades: somHandel(L.handler), closes: L.closes, actions: L.actions, rates: L.rates, index: L.index, renteFradrag: RENTE_FRADRAG, until });

/** Avkastning på aksjen og indeksen siden en dato, med utbytte. */
export function siden(L: Pick<Lest, "closes" | "actions" | "index">, symbol: string, dag: string, til: string, kurs?: number | null, indeks?: number | null) {
  const f = splitFactor(L.actions, symbol, dag);
  const ret = totalReturn(L.closes[symbol], L.actions, symbol, dag, til, kurs ? kurs / f : undefined);
  const a = indeks || closeAt(L.index, dag), b = closeAt(L.index, til);
  const idx = a && b ? (b / a - 1) * 100 : null;
  return { ret, idx, slo: ret !== null && idx !== null ? ret > idx : null };
}

// ---------- Oppgjør: ordre, anslag, vurderinger, sesongslutt og oppdrag ----------
async function gjorOpp(L: Lest): Promise<boolean> {
  if (!L.start) return false;
  const q = await sdb();
  let endret = false;

  // 1) Ordre som venter
  const venter = L.ordre.filter((o) => o.status === "venter").sort((a, b) => a.id - b.id);
  if (venter.length) {
    const syms = [...new Set(venter.map((o) => o.symbol))];
    const fra = venter.map((o) => o.placedAt).sort()[0];
    const [tk, br] = (await Promise.all([
      q`SELECT symbol, ts, price FROM spill_ticks WHERE symbol = ANY(${syms}) AND ts > ${fra} ORDER BY ts`,
      q`SELECT symbol, day::text AS d, open, high, low, close FROM spill_daily WHERE symbol = ANY(${syms}) AND day > ${osloDay(fra)} AND day <= ${L.today} ORDER BY day`,
    ])) as Row[][];
    for (const o of venter) {
      const splitt = L.actions.some((a) => a.kind === "splitt" && a.symbol === o.symbol && a.day > osloDay(o.placedAt) && a.day <= L.today);
      if (splitt) {
        await q`UPDATE spill_ordre SET status = 'kansellert', melding = 'Aksjen ble splittet. Legg inn ordren på nytt.', done_at = ${L.now.toISOString()} WHERE id = ${o.id} AND status = 'venter'`;
        endret = true;
        continue;
      }
      const ticks: Tick[] = tk.filter((r) => r.symbol === o.symbol).map((r) => ({ ts: iso(r.ts)!, p: Number(r.price) }));
      // Dagskursen for i dag er ikke ferdig ennå, så den brukes bare hvis innhentingen har stått (tryFill sjekker det)
      const bars: Bar[] = br.filter((r) => r.symbol === o.symbol && String(r.d) < L.today).map((r) => ({ d: String(r.d), o: num(r.open), h: num(r.high), l: num(r.low), c: Number(r.close) }));
      const f = tryFill({ side: o.side, type: o.type, limit: o.limit, placedAt: o.placedAt, expires: o.expires }, ticks, bars, spreadPct(L.aksjer[o.symbol]?.turnover));
      if (f) {
        if (await fyll(L, o, f)) endret = true;
      } else if (o.expires && L.today > o.expires) {
        await q`UPDATE spill_ordre SET status = 'utløpt', melding = 'Kursen nådde aldri grensen din.', done_at = ${L.now.toISOString()} WHERE id = ${o.id} AND status = 'venter'`;
        endret = true;
      }
    }
    if (endret) return true; // les på nytt, så resten regnes ut fra riktig beholdning
  }

  // 2) Anslag som har gått ut
  for (const a of L.anslag) {
    if (a.utfall !== null || a.slutt > (L.index.d.at(-1) ?? "")) continue;
    const u = siden(L, a.symbol, a.start, a.slutt, a.kurs, a.indeks);
    if (u.slo === null) continue;
    await q`UPDATE spill_anslag SET utfall = ${u.slo}, ret = ${u.ret}, idx = ${u.idx}, avgjort = ${a.slutt} WHERE id = ${a.id} AND utfall IS NULL`;
    endret = true;
  }

  // 3) Nye vurderinger
  const har = new Set(L.vurderinger.map((v) => v.nokkel));
  const ny = async (v: { nokkel: string; type: string; symbol: string; kort: number | null; dager?: number; tittel: string; lenke?: string | null; opened?: string }) => {
    if (har.has(v.nokkel)) return;
    har.add(v.nokkel);
    const op = v.opened ?? L.today;
    await q`INSERT INTO spill_vurdering (nokkel, type, symbol, kort_id, dager, tittel, lenke, opened, due) VALUES (${v.nokkel}, ${v.type}, ${v.symbol}, ${v.kort}, ${v.dager ?? null}, ${v.tittel.slice(0, 300)}, ${v.lenke ?? null}, ${op}, ${addDays(op, VURDER_FRIST)})
      ON CONFLICT (nokkel) DO NOTHING`;
    endret = true;
  };
  for (const k of L.kort) {
    if (!k.avgjortDag || (k.status !== "handlet" && k.status !== "stå over")) continue;
    for (const d of FASIT_DAGER) {
      if (addDays(k.avgjortDag, d) <= L.today) await ny({ nokkel: `fasit:${k.id}:${d}`, type: "fasit", symbol: k.symbol, kort: k.id, dager: d, tittel: `Fasit etter ${d === 30 ? "1 måned" : d === 91 ? "3 måneder" : "12 måneder"}` });
    }
  }
  const konto = kjor(L);
  if (konto.positions.length) {
    const eide = konto.positions.map((p) => p.symbol);
    const msg = (await q`SELECT id, symbol, title, kind, published FROM spill_meldinger WHERE symbol = ANY(${eide}) AND kind IN ('Rapport', 'Trading update', 'Innsideinformasjon') AND published > ${addDays(L.today, -45)} ORDER BY published DESC`) as Row[];
    for (const p of konto.positions) {
      const mine = L.vurderinger.filter((v) => v.symbol === p.symbol && v.type !== "fasit");
      if (mine.some((v) => !v.svart)) continue; // én åpen vurdering per aksje er nok
      const kortet = L.kort.find((k) => k.symbol === p.symbol && k.status === "handlet") ?? null;
      const forste = L.handler.filter((h) => h.symbol === p.symbol && h.side === "kjøp" && h.day >= p.since).map((h) => h.ts).sort()[0] ?? `${p.since}T00:00:00Z`;
      const sist = mine.map((v) => v.svart!).sort().at(-1);
      const etter = sist && sist > forste ? sist : forste;
      const nye = msg.filter((m) => m.symbol === p.symbol && iso(m.published)! > etter && iso(m.published)! <= L.now.toISOString());
      const m = nye.find((x) => x.kind === "Rapport") ?? nye[0];
      if (m) {
        await ny({ nokkel: `melding:${m.id}`, type: m.kind === "Rapport" ? "rapport" : "melding", symbol: p.symbol, kort: kortet?.id ?? null, tittel: String(m.title), lenke: `https://newsweb.oslobors.no/message/${m.id}` });
        continue;
      }
      // Kursgrensene du skrev i kortet
      const d = kortet?.data, f = kortet?.avgjortDag ? splitFactor(L.actions, p.symbol, kortet.avgjortDag) : 1;
      if (kortet && d?.under && p.price <= d.under / f) { await ny({ nokkel: `pris:${kortet.id}:under`, type: "pris", symbol: p.symbol, kort: kortet.id, tittel: `Kursen er under grensen din på ${kr2(d.under / f)}` }); if (endret) continue; }
      if (kortet && d?.over && p.price >= d.over / f) { await ny({ nokkel: `pris:${kortet.id}:over`, type: "pris", symbol: p.symbol, kort: kortet.id, tittel: `Kursen er over grensen din på ${kr2(d.over / f)}` }); if (endret) continue; }
      // Kursfall fra kjøpet, eller fra forrige gang du vurderte et kursfall
      const forr = mine.filter((v) => v.type === "fall" && v.svart).map((v) => osloDay(v.svart!)).sort().at(-1);
      const ref = forr && forr > p.since ? closeAt(L.closes[p.symbol], forr) : p.avg;
      if (ref && p.price <= ref * (1 - KURSFALL_PCT / 100)) await ny({ nokkel: `fall:${p.symbol}:${forr ?? p.since}`, type: "fall", symbol: p.symbol, kort: kortet?.id ?? null, tittel: `Kursen har falt ${Math.round((1 - p.price / ref) * 100)} % siden ${forr && forr > p.since ? "forrige vurdering" : "du kjøpte"}` });
    }
  }
  if (endret) return true;

  // 4) Sesongslutt
  const s = L.sesonger.at(-1);
  if (s && !s.avsluttet && L.today > s.slutt && (L.index.d.at(-1) ?? "") >= s.slutt) {
    const r = regnSesong(L, konto, s);
    const res: SesongResultat = {
      poeng: r.poeng.total, ret: r.stat.ret, idx: r.stat.idx, excess: r.stat.excess, ci: r.stat.ci, dager: r.stat.n, kort: r.kort.length, handler: r.handler, brier: brier(r.anslag),
      deler: [["Meravkastning", r.poeng.meravkastning], ["Kjøpskort", r.poeng.kort], ["Treffsikkerhet", r.poeng.treff], ["Disiplin", r.poeng.disiplin]].map(([navn, x]) => { const y = x as { poeng: number; maks: number; tekst: string }; return { navn: String(navn), poeng: y.poeng, maks: y.maks, tekst: y.tekst }; }),
    };
    await q`UPDATE spill_sesong SET resultat = ${JSON.stringify(res)}::jsonb, avsluttet = ${L.now.toISOString()} WHERE nr = ${s.nr} AND avsluttet IS NULL`;
    return true;
  }

  // 5) Oppdrag
  const ferdig = new Set(L.oppdrag.map((o) => o.id));
  const bestatt = ferdig.has("verktoy") ? undefined : new Set(Object.values(await progress()).filter((p) => p.passed).map((p) => p.id));
  const kurs = (await lesTilgang()).alle;
  for (const o of sjekkOppdrag({ ...L, konto, bestatt, kurs })) {
    if (ferdig.has(o.id)) continue;
    await q`INSERT INTO spill_oppdrag (id, done_at, detalj) VALUES (${o.id}, ${L.now.toISOString()}, ${o.detalj}) ON CONFLICT (id) DO NOTHING`;
    endret = true;
  }
  return endret;
}
const kr2 = (v: number) => `${v.toFixed(2).replace(".", ",")} kr`;

/** Gjennomfører en ordre. Oppdateringen og handelen skjer i samme spørring, så en ordre aldri kan fylles to ganger. */
export async function fyll(L: Lest, o: OrdreRad, f: { ts: string; day: string; ref: number; price: number }): Promise<boolean> {
  const q = await sdb();
  const k = kjor(L);
  let qty = o.qty, melding: string | null = null;
  if (o.side === "kjøp") {
    const maks = Math.floor((k.cash - kurtasje(Math.min(k.cash, qty * f.price))) / f.price);
    if (maks < qty) { qty = Math.max(0, maks); melding = "Kursen steg før ordren gikk gjennom, så antallet ble satt ned til det du hadde penger til."; }
  } else {
    const eier = Math.floor((k.positions.find((p) => p.symbol === o.symbol)?.qty ?? 0) + 1e-6);
    if (eier < qty) { qty = eier; melding = "Antallet ble satt ned til det du eide."; }
  }
  if (qty <= 0) {
    await q`UPDATE spill_ordre SET status = 'avvist', melding = ${o.side === "kjøp" ? "Ikke nok kontanter da ordren skulle gjennomføres." : "Du eide ikke aksjen lenger."}, done_at = ${L.now.toISOString()} WHERE id = ${o.id} AND status = 'venter'`;
    return true;
  }
  const fee = kurtasje(qty * f.price);
  const r = (await q`WITH o AS (UPDATE spill_ordre SET status = 'fylt', melding = ${melding}, done_at = ${L.now.toISOString()} WHERE id = ${o.id} AND status = 'venter' RETURNING id, kort_id, symbol, side)
    INSERT INTO spill_handler (ordre_id, kort_id, symbol, side, day, ts, qty, price, ref, fee) SELECT id, kort_id, symbol, side, ${f.day}::date, ${f.ts}::timestamptz, ${qty}::int, ${f.price}::float8, ${f.ref}::float8, ${fee}::float8 FROM o
    ON CONFLICT (ordre_id) DO NOTHING RETURNING *, day::text AS dag`) as Row[];
  if (r[0]) L.handler.push({ id: Number(r[0].id), ordre_id: o.id, kort_id: o.kort_id, symbol: o.symbol, side: o.side, day: f.day, ts: f.ts, qty, price: f.price, ref: f.ref, fee });
  return r.length > 0;
}

/** Alt som teller i en sesong: dagene, kortene, anslagene, disiplinen og poengene. */
export function regnSesong(L: Lest, konto: Konto, s: Sesong) {
  const til = L.today < s.slutt ? L.today : s.slutt;
  const i0 = Math.max(0, konto.days.findLastIndex((d) => d.d < s.start));
  const dager = konto.days.slice(i0).filter((d, i) => i === 0 || d.d <= s.slutt);
  const rf = Math.max(0, (L.rates.at(-1)?.rate ?? 0) - RENTE_FRADRAG);
  const stat = stats(dager, rf);
  const inne = (d: string | null) => !!d && d >= s.start && d <= s.slutt;
  const kort = L.kort.filter((k) => k.levert && inne(osloDay(k.levert)) && k.siste !== null);
  const anslag = [...L.anslag.filter((a) => a.utfall !== null && inne(a.avgjort)).map((a) => ({ p: a.p, outcome: a.utfall! })), ...L.tm.filter((t) => inne(osloDay(t.svart))).map((t) => ({ p: t.p, outcome: t.utfall }))];
  const handler = L.handler.filter((h) => inne(h.day));
  const trekk: Trekk[] = [];
  for (const v of L.vurderinger) {
    const sent = v.svart ? osloDay(v.svart) > v.due : til > v.due;
    if (sent && v.due >= s.start && v.due <= s.slutt) trekk.push({ tekst: `${tick(v.symbol)}: vurderingen «${v.tittel}» ble ikke besvart innen fristen ${dato(v.due)}`, poeng: 15 });
  }
  for (const o of L.ordre) {
    if (o.status !== "fylt" || !inne(osloDay(o.placedAt))) continue;
    for (const b of o.brudd) trekk.push({ tekst: `${tick(o.symbol)}: ${b}`, poeng: 20 });
  }
  const gj = dager.reduce((a, d) => a + d.nav, 0) / (dager.length || 1), sum = (side: string) => handler.filter((h) => h.side === side).reduce((a, h) => a + h.qty * h.price, 0);
  const oms = gj && stat.n ? (Math.min(sum("kjøp"), sum("salg")) / gj) * (252 / Math.max(20, stat.n)) * 100 : 0;
  if (oms > 100) trekk.push({ tekst: `Du bytter ut ${Math.round(oms)} % av porteføljen i året. Det koster kurtasje og spread`, poeng: oms > 200 ? 40 : 20 });
  const { rg, pg, rl, pl } = konto.pgr;
  const disp = rg + rl >= 5 && rg + pg && rl + pl ? rg / (rg + pg) - rl / (rl + pl) : null;
  if (disp !== null && disp > 0.2 && s === L.sesonger.at(-1)) trekk.push({ tekst: "Du selger vinnere oftere enn tapere (disposisjonseffekten)", poeng: 20 });
  const oppdrag = L.oppdrag.filter((o) => inne(osloDay(o.done))).length;
  return { dager, stat, kort, anslag, handler: handler.length, trekk, oms, disp, poeng: poeng({ stat, kortpoeng: kort.map((k) => k.siste!), oppdrag, anslag, trekk }) };
}
const dato = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;

/** Tilstanden for en side i spillet. Er opplæringen ikke bestått, sendes du dit i stedet. */
export async function sidetilstand(krav: "full" | "prove" = "full") {
  const o = await slippInn(krav);
  return Object.assign(await tilstand(), { prove: o.prove, opplaring: o });
}

/** Innloggingen sjekkes i hver side, ikke bare i layouten, siden Next kan hente en side uten å kjøre layouten på nytt. */
export async function krevInnlogging() {
  if (!(await authed())) redirect("/login?neste=/spill");
}

/** Hele tilstanden, ferdig oppgjort. Regnes ut én gang per sidevisning. */
export const tilstand = cache(async (): Promise<Tilstand & { L: Lest }> => {
  await krevInnlogging();
  const now = new Date();
  let L = await les(now);
  for (let i = 0; i < 6 && (await gjorOpp(L)); i++) L = await les(now);
  return regn(L);
});

export async function regn(L: Lest): Promise<Tilstand & { L: Lest }> {
  const konto = kjor(L);
  const sesong = L.sesonger.at(-1) ?? null;
  const tom: Sesong = { nr: 0, start: L.today, slutt: addDays(L.today, 91), regler: STANDARD_REGLER, brev: null, resultat: null, avsluttet: null };
  const r = regnSesong(L, konto, sesong ?? tom);
  const prog = await progress();
  const c = course();
  const bestatt = new Set(Object.values(prog).filter((p) => p.passed).map((p) => p.id));
  const fasitkort = new Set(L.vurderinger.filter((v) => v.type === "fasit" && v.svart).map((v) => v.kort_id)).size;
  const alle = L.anslag.filter((a) => a.utfall !== null).map((a) => ({ p: a.p, outcome: a.utfall! }));
  const n = nivaer({ bestatt, rekkefolge: c.order, fasitkort, brier: brier(alle), nAnslag: alle.length, sesongerOver: L.sesonger.filter((s) => s.resultat && s.resultat.excess > 0).length });
  const rf = L.rates.at(-1)?.rate ?? 0;
  const reservert = L.ordre.filter((o) => o.status === "venter" && o.side === "kjøp").reduce((a, o) => a + o.qty * (o.limit ?? o.est ?? 0) * 1.002 + 79, 0);
  return {
    L, now: L.now, today: L.today, startDag: L.start, cash0: L.cash0, sesong, sesonger: L.sesonger, aktiv: !!sesong && !sesong.avsluttet && L.today <= sesong.slutt,
    aksjer: L.aksjer, kurser: L.kurser, closes: L.closes, actions: L.actions, index: L.index, konto, dager: r.dager, stat: r.stat, statTotal: stats(konto.days, Math.max(0, rf - RENTE_FRADRAG)),
    handler: L.handler, ordre: L.ordre, kort: L.kort, anslag: L.anslag, vurderinger: L.vurderinger, tm: L.tm, oppdrag: L.oppdrag, poeng: r.poeng, niva: n.niva, nivaer: n.liste, styringsrente: rf, reservert,
    apen: isOpen(L.now, L.kurser[INDEKS]?.time ?? null) || Object.values(L.kurser).some((k) => isOpen(L.now, k.time)), bestatt: c.order.filter((x) => bestatt.has(x)).length, kapitler: c.order.length,
  };
}

/** Utfallet til et kort så langt, og hvilken av de fire rutene det havner i. */
export function utfallForKort(t: Pick<Tilstand, "closes" | "actions" | "index">, k: Kort, til: string, grunner?: string): Utfall {
  if (!k.avgjortDag) return { ret: null, idx: null, slo: null };
  const u = siden(t, k.symbol, k.avgjortDag, til, k.kurs, k.indeks);
  if (u.slo === null) return u;
  const godt = k.status === "stå over" ? !u.slo : u.slo;
  const god = (k.siste ?? 0) >= GOD_BESLUTNING && !(godt && grunner === "nei");
  return { ...u, rute: rute(god, godt) };
}
export const ANSLAG = ANSLAG_DAGER;
export { dayDiff };
