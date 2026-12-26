import { NextResponse } from "next/server";
import { authed, deny } from "@/lib/notes";
import { type Row, sdb, SYMBOL } from "@/lib/spill/base";
import { avbryt, avgjor, FORSOK, type Forslag, leggInn, prov } from "@/lib/spill/handel";
import { type KortData, mangler, MIN } from "@/lib/spill/kort";
import { addDays, osloDay } from "@/lib/spill/motor";
import { finnOppdrag } from "@/lib/spill/opplaring/alle";
import { bestaProve, lagreOppdrag, lesTilgang } from "@/lib/spill/opplaring/lager";
import { tilbakemelding } from "@/lib/spill/opplaring/sensor";
import { GOD_BESLUTNING, PROVEFORSOK, SESONG_DAGER, START_KONTANTER } from "@/lib/spill/regler";
import { TYPER } from "@/lib/spill/kvalitet";
import { lagSnap, magiskRang, sammendrag, selskap } from "@/lib/spill/selskap";
import { vurder } from "@/lib/spill/sensor";
import { svar as tmSvar } from "@/lib/spill/tidsmaskin";
import { tilstand, utfallForKort } from "@/lib/spill/tilstand";
import { basis } from "@/lib/spill/tall";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Det du trenger til sluttprøven. Alt annet er låst til opplæringen er bestått. */
const PROVE_OK = new Set(["nyttkort", "lagre", "slettkort", "lever", "svarmot", "sammendrag"]);

const feil = (error: string, status = 400, mer: Record<string, unknown> = {}) => NextResponse.json({ error, ...mer }, { status });
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const tall = (v: unknown, lo: number, hi: number): number | null => { const n = Number(v); return v === null || v === undefined || v === "" || !Number.isFinite(n) ? null : Math.min(hi, Math.max(lo, n)); };

/** Bare kjente felt og rimelige lengder slipper inn i databasen. */
function rens(d: Record<string, unknown>): KortData {
  const out: KortData = {
    modell: txt(d.modell, 2500), varsel: txt(d.varsel, 2500), verdiTekst: txt(d.verdiTekst, 2500), konkurrent: SYMBOL.test(String(d.konkurrent ?? "")) ? String(d.konkurrent) : "", konkurrentTekst: txt(d.konkurrentTekst, 2500),
    grunn1: txt(d.grunn1, 1500), grunn2: txt(d.grunn2, 1500), p91: tall(d.p91, 1, 99), p365: tall(d.p365, 1, 99), pTekst: txt(d.pTekst, 1500), salg: txt(d.salg, 1500), over: tall(d.over, 0, 1e7), under: tall(d.under, 0, 1e7), vekt: tall(d.vekt, 0, 20), vektTekst: txt(d.vektTekst, 1500),
  };
  out.type = TYPER.find((x) => x.id === d.type)?.id ?? "";
  const f = (d.fv ?? {}) as Record<string, unknown>;
  out.fv = { g: tall(f.g, -50, 100) ?? undefined, pe: tall(f.pe, 0.5, 300) ?? undefined, ar: tall(f.ar, 1, 30) ?? undefined };
  const t = (d.tall ?? {}) as Record<string, unknown>;
  out.tall = Object.fromEntries(Object.entries(t).slice(0, 12).filter(([k]) => /^[a-z0-9]{1,12}$/.test(k)).map(([k, v]) => [k, txt(v, 900)]));
  const v = d.verdi as Record<string, unknown> | undefined;
  if (v && ["vekst", "pe", "evebitda", "dcf", "bank", "utvidet"].includes(String(v.metode))) {
    const n = (x: unknown) => { const y = Number(x); return x !== "" && x !== null && x !== undefined && Number.isFinite(y) ? y : (undefined as unknown as number); };
    const sc = (x: unknown) => { const y = (x ?? {}) as Record<string, unknown>; return { vekst: n(y.vekst), multippel: n(y.multippel), tall: n(y.tall), margin: n(y.margin), roe: n(y.roe) }; };
    const s = (v.scenarier ?? {}) as Record<string, unknown>, w = (v.vekter ?? {}) as Record<string, unknown>;
    out.verdi = { metode: v.metode as never, krav: n(v.krav), langsiktig: n(v.langsiktig), netto: n(v.netto), aksjer: n(v.aksjer), fx: n(v.fx), start: n(v.start), marginNa: n(v.marginNa), skatt: n(v.skatt), salgKapital: n(v.salgKapital), ar: n(v.ar), utbytte: n(v.utbytte),
      scenarier: { svak: sc(s.svak), normal: sc(s.normal), sterk: sc(s.sterk) }, vekter: { svak: n(w.svak) ?? 0, normal: n(w.normal) ?? 0, sterk: n(w.sterk) ?? 0 } };
  }
  return out;
}

export async function POST(req: Request) {
  if (!(await authed())) return deny();
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const q = await sdb();
  try {
    const o = await lesTilgang(), type = String(b.type ?? "");
    if (!o.bestatt && !type.startsWith("opplaring-") && !(o.prove && PROVE_OK.has(type))) return feil("Dette er låst til du har bestått opplæringen.", 403, { laast: true });
    switch (type) {
      // ---------- Opplæringen ----------
      case "opplaring-lagre": {
        const r = await lagreOppdrag(String(b.id ?? ""), { svar: b.svar, steg: b.steg, nytt: b.nytt === true });
        return "feil" in r ? feil(r.feil, r.status) : NextResponse.json(r);
      }
      case "opplaring-ki": {
        const s = finnOppdrag(String(b.id ?? ""))?.steg.find((x) => x.id === b.steg);
        if (!s || s.t !== "skriv") return feil("Fant ikke oppgaven.", 404);
        const r = await tilbakemelding(s, txt(b.tekst, 2500));
        return "error" in r ? feil(r.error, r.status) : NextResponse.json(r);
      }
      // ---------- Sesong ----------
      case "sesong": {
        const t = await tilstand();
        if (t.aktiv) return feil("Du har alt en sesong i gang.");
        const r = { maksKjopPerMnd: Math.round(tall(b.maksKjopPerMnd, 1, 10) ?? 4), minMargin: Math.round(tall(b.minMargin, 0, 50) ?? 10), maksVekt: Math.round(tall(b.maksVekt, 3, 10) ?? 6), strategi: txt(b.strategi, 1500).trim() };
        if (r.strategi.length < 60) return feil("Skriv strategien din med minst 60 tegn.");
        await q`INSERT INTO spill_konto (id, start_day, cash0) VALUES (1, ${t.today}, ${START_KONTANTER}) ON CONFLICT (id) DO NOTHING`;
        const nr = (t.sesong?.nr ?? 0) + 1;
        await q`INSERT INTO spill_sesong (nr, start_day, end_day, regler) VALUES (${nr}, ${t.today}, ${addDays(t.today, SESONG_DAGER)}, ${JSON.stringify(r)}::jsonb) ON CONFLICT (nr) DO NOTHING`;
        return NextResponse.json({ ok: true, nr });
      }
      case "brev": {
        const t = await tilstand();
        const nr = Number(b.nr), s = t.sesonger.find((x) => x.nr === nr);
        if (!s) return feil("Ukjent sesong", 404);
        await q`UPDATE spill_sesong SET brev = ${txt(b.tekst, 6000)} WHERE nr = ${nr}`;
        return NextResponse.json({ ok: true });
      }
      // ---------- Kjøpskort ----------
      case "nyttkort": {
        const s = String(b.symbol ?? "");
        const t = await tilstand(), a = t.aksjer[s];
        if (!a) return feil("Ukjent aksje", 404);
        if (!t.aktiv && !o.prove) return feil("Start en sesong først.");
        if (a.tier > 1 && t.niva < 2 && !t.konto.positions.some((p) => p.symbol === s)) return feil("Aksjen låses opp på nivå 2.");
        const har = t.kort.find((k) => k.symbol === s && (k.status === "utkast" || (k.status === "levert" && k.levert && osloDay(k.levert) >= addDays(t.today, -30))));
        if (har) return NextResponse.json({ id: har.id });
        const [r] = (await q`INSERT INTO spill_kort (symbol) VALUES (${s}) RETURNING id`) as Row[];
        return NextResponse.json({ id: Number(r.id) });
      }
      case "lagre": {
        const r = (await q`UPDATE spill_kort SET data = ${JSON.stringify(rens((b.data ?? {}) as Record<string, unknown>))}::jsonb, updated_at = now() WHERE id = ${Number(b.id)} AND status = 'utkast' RETURNING id`) as Row[];
        return r.length ? NextResponse.json({ ok: true }) : feil("Kortet er låst.", 409);
      }
      case "slettkort": {
        const r = (await q`DELETE FROM spill_kort WHERE id = ${Number(b.id)} AND status = 'utkast' AND forsok = 0 RETURNING id`) as Row[];
        return r.length ? NextResponse.json({ ok: true }) : feil("Bare utkast kan slettes.", 409);
      }
      case "lever": {
        const t = await tilstand(), k = t.kort.find((x) => x.id === Number(b.id));
        if (!k) return feil("Fant ikke kortet", 404);
        if (k.status !== "utkast" && k.status !== "levert") return feil("Kortet er låst.", 409);
        const maks = o.prove ? PROVEFORSOK : FORSOK;
        if (k.forsok >= maks) return feil(o.prove ? `Du har brukt alle ${maks} forsøkene på dette kortet. Lag et kort om en annen aksje.` : `Du har brukt alle ${maks} forsøkene. Bestem deg nå: kjøp eller stå over.`, 409);
        const d = rens((b.data ?? k.data) as Record<string, unknown>);
        if (d.verdi?.metode === "utvidet" && t.niva < 2) return feil("Den utvidede DCF-modellen låses opp på nivå 2.");
        const s = await selskap(k.symbol);
        if (!s?.kurs) return feil("Mangler kurs på aksjen akkurat nå.", 503);
        const bank = basis(s.g).bank, nv = s.varsler.filter((v) => v.status === "se").length;
        const m = mangler(d, { bank, varsler: nv, kurs: s.kurs.price });
        if (m.length) return feil("Kortet er ikke ferdig.", 422, { mangler: m });
        if (d.konkurrent === k.symbol) return feil("Konkurrenten må være et annet selskap.");
        let konk = s.peers.find((p) => p.symbol === d.konkurrent) ?? null;
        if (!konk) { const c = await selskap(d.konkurrent!); if (c) konk = { symbol: c.aksje.symbol, navn: c.aksje.name, bransje: c.aksje.industry, tall: Object.fromEntries(c.tall.map((x) => [x.id, x.v])) }; }
        const rang = await magiskRang().catch(() => ({}) as Awaited<ReturnType<typeof magiskRang>>);
        const snap = { ...lagSnap(s, d, konk, t.today, rang[k.symbol]?.rang ?? null), bank };
        const sensor = await vurder(d, snap, s.tall);
        const r = (await q`UPDATE spill_kort SET data = ${JSON.stringify(d)}::jsonb, snap = ${JSON.stringify(snap)}::jsonb, sensor = ${JSON.stringify(sensor)}::jsonb, status = 'levert', levert_at = ${t.now.toISOString()},
          forste = coalesce(forste, ${sensor.sum}), siste = ${sensor.sum}, forsok = forsok + 1, updated_at = now() WHERE id = ${k.id} AND status IN ('utkast', 'levert') AND forsok = ${k.forsok} RETURNING id`) as Row[];
        if (!r.length) return feil("Kortet ble endret i en annen fane. Last siden på nytt.", 409);
        const bestatt = o.prove && sensor.sum >= GOD_BESLUTNING;
        if (bestatt) await bestaProve(k.id, sensor.sum);
        return NextResponse.json({ ok: true, sensor, snap, forsok: k.forsok + 1, bestatt });
      }
      case "svarmot": {
        const s = txt(b.tekst, 2000).trim();
        if (s.length < MIN.svarMot) return feil(`Skriv minst ${MIN.svarMot} tegn.`);
        await q`UPDATE spill_kort SET svar_mot = ${s}, updated_at = now() WHERE id = ${Number(b.id)} AND status = 'levert'`;
        return NextResponse.json({ ok: true });
      }
      case "staover": {
        const t = await tilstand(), k = t.kort.find((x) => x.id === Number(b.id));
        if (!k || k.status !== "levert") return feil("Kortet må være levert først.", 409);
        await avgjor(t, k, "stå over");
        return NextResponse.json({ ok: true });
      }
      // ---------- Ordre ----------
      case "prov":
      case "ordre": {
        const t = await tilstand();
        const f: Forslag = { symbol: String(b.symbol ?? ""), side: b.side === "salg" ? "salg" : "kjøp", type: b.ordretype === "limit" ? "limit" : "marked", qty: Math.floor(Number(b.qty) || 0), limit: tall(b.limit, 0, 1e7), kortId: Number(b.kortId) || null, grunn: txt(b.grunn, 40), notat: txt(b.notat, 1000) };
        if (b.type === "prov") return NextResponse.json(prov(t, f));
        if (f.side === "kjøp") { const k = t.kort.find((x) => x.id === f.kortId); if (k && (k.svarMot ?? "").length < MIN.svarMot) return feil("Svar på motargumentet før du legger inn ordren."); }
        const r = await leggInn(t, f, b.godtaBrudd === true);
        if (r.feil) return feil(r.feil[0], 422, { feil: r.feil });
        return NextResponse.json(r);
      }
      case "avbryt": {
        const t = await tilstand();
        return (await avbryt(t, Number(b.id))) ? NextResponse.json({ ok: true }) : feil("Ordren er alt gjennomført eller avbrutt.", 409);
      }
      // ---------- Vurderinger ----------
      case "vurdering": {
        const t = await tilstand(), v = t.vurderinger.find((x) => x.id === Number(b.id));
        if (!v) return feil("Fant ikke vurderingen", 404);
        if (v.svart) return feil("Vurderingen er alt besvart.", 409);
        const k = t.kort.find((x) => x.id === v.kort_id) ?? null;
        if (v.type === "fasit" && k?.avgjortDag) {
          const s = { tese: txt(b.tese, 10), grunner: txt(b.grunner, 10), laerdom: txt(b.laerdom, 2000).trim() };
          if (!["ja", "delvis", "nei"].includes(s.tese) || !["ja", "delvis", "nei"].includes(s.grunner)) return feil("Svar på begge spørsmålene.");
          if (s.laerdom.length < 20) return feil("Skriv hva du lærte (minst 20 tegn).");
          const til = addDays(k.avgjortDag, v.dager ?? 30);
          const u = utfallForKort(t, k, til < t.today ? til : t.today, s.grunner);
          await q`UPDATE spill_vurdering SET svart_at = ${t.now.toISOString()}, svar = ${JSON.stringify(s)}::jsonb, utfall = ${JSON.stringify(u)}::jsonb WHERE id = ${v.id} AND svart_at IS NULL`;
          return NextResponse.json({ ok: true, utfall: u });
        }
        const s = { valg: txt(b.valg, 10), tese: txt(b.tese, 10), hvorfor: txt(b.hvorfor, 2000).trim(), kurs: String(t.kurser[v.symbol]?.price ?? "") };
        if (!["hold", "mer", "selg"].includes(s.valg)) return feil("Velg hold, kjøp mer eller selg.");
        if (!["ja", "delvis", "nei"].includes(s.tese)) return feil("Svar på om tesen fortsatt holder.");
        if (s.hvorfor.length < 25) return feil("Skriv hvorfor (minst 25 tegn).");
        await q`UPDATE spill_vurdering SET svart_at = ${t.now.toISOString()}, svar = ${JSON.stringify(s)}::jsonb WHERE id = ${v.id} AND svart_at IS NULL`;
        return NextResponse.json({ ok: true });
      }
      // ---------- Tidsmaskin ----------
      case "tidsmaskin": {
        const p = tall(b.p, 1, 99), grunn = txt(b.grunn, 300);
        if (p === null || !grunn) return feil("Svar på alle spørsmålene.");
        const f = await tmSvar(String(b.id ?? ""), { regn: tall(b.regn, -1e9, 1e9), grunn, p, valg: b.valg === "kjøpe" ? "kjøpe" : "stå over", tekst: txt(b.tekst, 1500) }, new Date());
        return f ? NextResponse.json({ ok: true, fasit: f }) : feil("Fant ikke situasjonen", 404);
      }
      // ---------- Sammendrag av rapport ----------
      case "sammendrag": {
        const r = await sammendrag(Number(b.id));
        return "error" in r ? feil(r.error, r.status) : NextResponse.json(r);
      }
      default:
        return feil("Ukjent forespørsel");
    }
  } catch (e) {
    console.error("spill:", e instanceof Error ? e.name : "feil"); // aldri innholdet: loggen skal ikke ha spilldata
    return feil("Noe gikk galt hos oss. Prøv igjen.", 500);
  }
}
