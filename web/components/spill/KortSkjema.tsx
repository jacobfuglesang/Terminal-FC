"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KRITERIER, type KortData, mangler, MIN, type Sensor } from "@/lib/spill/kort";
import { KUTT, TYPER } from "@/lib/spill/kvalitet";
import { GOD_BESLUTNING, KORTFORSOK, MAKS_VEKT, PROVEFORSOK } from "@/lib/spill/regler";
import type { Tall, Varsel } from "@/lib/spill/tall";
import { vis } from "@/lib/spill/tall";
import { EVIG, KRAV, type Metode, METODER, type Navn, omvendt, resultat, type Scenario, sluttandel, vekstAvkastning, verdi, type Verdsettelse } from "@/lib/spill/verdi";
import { feiltekst, send, SpillFeil } from "./api";
import Avkastning from "./Avkastning";
import Link from "next/link";
import { MAL, TALLORD } from "@/lib/spill/opplaring/hjelp";
import Kap from "./Kap";
import Hjelp from "./opplaring/Hjelp";
import { Ord } from "./opplaring/Rik";
import OrdrePanel from "./OrdrePanel";
import { kurs as fk, nf, prosent } from "./vis";

export type Grunntall = { eps: number | null; epsNeste: number | null; bvps: number | null; ebitda: number | null; fcf: number | null; omsetning: number | null; netto: number | null; aksjer: number | null; margin: number | null; skatt: number | null; kapital: number | null; roe: number | null; vekst: number | null; valuta: string; fx: number | null; justert: { fcf: number; sbc: number; vekstcapex: number; justert: number } | null; analytiker: number | null; dps: number | null; pe: number | null; epsc: number | null };
type Konk = { symbol: string; navn: string; tall: Record<string, number | null> | null };
type Props = {
  id: number; symbol: string; navn: string; status: string; start: KortData; kurs: number; bank: boolean; tall: Tall[]; varsler: Varsel[]; g: Grunntall; naere: Konk[]; alle: { symbol: string; navn: string }[];
  niva: number; sensor: Sensor | null; forsok: number; forste: number | null; svarMot: string | null; nav: number; apen: boolean; regler: { minMargin: number; maksVekt: number }; valuta: string; tallIds: string[];
  modus: "vanlig" | "prove" | "bestatt" | "vent"; hjelp: boolean; // prove: sluttprøven i opplæringen. bestatt: rett etterpå. vent: mellom to sesonger
};
const SC: { id: Navn; navn: string }[] = [{ id: "svak", navn: "Svak" }, { id: "normal", navn: "Normal" }, { id: "sterk", navn: "Sterk" }];
const les = (s: string): number | undefined => { const v = Number(s.replace(/\s/g, "").replace("−", "-").replace(",", ".")); return s.trim() === "" || !Number.isFinite(v) ? undefined : v; };
const rund = (v: number | null, d = 0) => (v === null ? 0 : Math.round(v * 10 ** d) / 10 ** d);

/** Tallfelt som lar deg skrive komma og minus uten at markøren hopper. */
function Tallfelt({ v, sett, navn, enhet, bred }: { v: number | undefined | null; sett: (v: number | undefined) => void; navn: string; enhet?: string; bred?: boolean }) {
  const [t, setT] = useState(v === undefined || v === null ? "" : String(v).replace(".", ","));
  const sist = useRef(v);
  useEffect(() => { if (v !== sist.current && les(t) !== (v ?? undefined)) setT(v === undefined || v === null ? "" : String(v).replace(".", ",")); sist.current = v; }, [v, t]);
  return <span className={`g-tall${bred ? " bred" : ""}`}><input aria-label={navn} inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); const n = les(e.target.value); sist.current = n; sett(n); }} />{enhet && <em>{enhet}</em>}</span>;
}

function Tekst({ id, navn, v, sett, min, rader = 3, hjelp, last, mal }: { id: string; navn: string; v?: string; sett: (s: string) => void; min: number; rader?: number; hjelp?: string; last?: boolean; mal?: string }) {
  const n = (v ?? "").trim().length, prikker = (v ?? "").includes("…");
  return (
    <label className="g-blokk" htmlFor={id}>{navn}
      {hjelp && <small>{hjelp}</small>}
      <textarea id={id} rows={rader} value={v ?? ""} disabled={last} onChange={(e) => sett(e.target.value)} />
      <span className={`g-teller${n >= min && !prikker ? " ok" : ""}`}>{mal && !n && !last && <button type="button" className="g-lenke g-mal" onClick={(e) => { e.preventDefault(); sett(mal); }}>Sett inn en mal</button>}{prikker ? "Bytt ut prikkene (…) med dine egne ord" : n >= min ? "✓" : `${n} av minst ${min} tegn`}</span>
    </label>
  );
}

export default function KortSkjema(p: Props) {
  const router = useRouter();
  const [d, setD] = useState<KortData>(() => ({ ...p.start, vekt: p.start.vekt ? Math.min(p.start.vekt, MAKS_VEKT) : 5, verdi: p.start.verdi ?? grunn(p, (p.g.eps ?? 0) > 0 ? "vekst" : p.bank ? "bank" : "dcf") }));
  const [lagret, setLagret] = useState<"" | "lagrer" | "lagret" | "feil">("");
  const [sensor, setSensor] = useState(p.sensor);
  const [forsok, setForsok] = useState(p.forsok);
  const [status, setStatus] = useState(p.status);
  const [feil, setFeil] = useState("");
  const [sender, setSender] = useState(false);
  const [vismangler, setVismangler] = useState(false);
  const [endret, setEndret] = useState(false);
  const venter = useRef<ReturnType<typeof setTimeout> | null>(null);
  const siste = useRef(d);
  const topp = useRef<HTMLDivElement>(null);

  const lagre = useCallback(async () => {
    if (venter.current) { clearTimeout(venter.current); venter.current = null; }
    setLagret("lagrer");
    try { await send({ type: "lagre", id: p.id, data: siste.current }); setLagret("lagret"); } catch { setLagret("feil"); }
  }, [p.id]);
  const sett = useCallback((del: Partial<KortData>) => {
    setD((x) => { const y = { ...x, ...del }; siste.current = y; return y; });
    setEndret(true);
    if (status !== "utkast") return; // etter levering sendes endringene først når du leverer på nytt
    if (venter.current) clearTimeout(venter.current);
    venter.current = setTimeout(lagre, 900);
  }, [lagre, status]);
  useEffect(() => { const f = () => { if (venter.current) lagre(); }; window.addEventListener("tfc-before-lock", f); window.addEventListener("pagehide", f); return () => { window.removeEventListener("tfc-before-lock", f); window.removeEventListener("pagehide", f); }; }, [lagre]);

  const v = d.verdi!;
  const settV = (x: Partial<Verdsettelse>) => sett({ verdi: { ...v, ...x } });
  const settS = (n: Navn, x: Partial<Scenario>) => settV({ scenarier: { ...v.scenarier, [n]: { ...v.scenarier[n], ...x } } });
  const varsler = p.varsler.filter((x) => x.status === "se");
  const m = useMemo(() => mangler(d, { bank: p.bank, varsler: varsler.length, kurs: p.kurs }), [d, p.bank, p.kurs, varsler.length]);
  const r = resultat(v, p.kurs);
  const ferdig = Array.from({ length: 9 }, (_, i) => !m.some((x) => x.steg === i + 1));
  const klar = m.length === 0, forsteTomme = ferdig.indexOf(false) + 1, maks = p.modus === "prove" ? PROVEFORSOK : KORTFORSOK;
  const last = sender;

  async function lever() {
    setFeil("");
    if (!klar) { setVismangler(true); return; }
    setSender(true);
    try {
      if (venter.current) { clearTimeout(venter.current); venter.current = null; }
      const x = await send<{ sensor: Sensor; forsok: number; bestatt?: boolean }>({ type: "lever", id: p.id, data: d });
      setSensor(x.sensor); setForsok(x.forsok); setStatus("levert"); setEndret(false); if (x.bestatt) router.refresh(); // låser opp menyen
      topp.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      const mg = e instanceof SpillFeil && Array.isArray(e.data.mangler) ? (e.data.mangler as { tekst: string }[]).map((x) => x.tekst).join(". ") : "";
      setFeil(mg || feiltekst(e));
    } finally { setSender(false); }
  }

  const T = (id: string) => p.tall.find((t) => t.id === id);
  const konk = p.naere.find((x) => x.symbol === d.konkurrent)?.tall ?? null;
  const steg = (n: number, tittel: string, kap: string, barn: React.ReactNode) => (
    <section className="g-steg" id={`del-${n}`} aria-labelledby={`del-${n}-t`}>
      <header><span className={`g-nr${ferdig[n - 1] ? " ok" : ""}`} aria-hidden="true">{ferdig[n - 1] ? "✓" : n}</span><h2 id={`del-${n}-t`}>{tittel}</h2><Kap id={kap} kort /></header>
      <Hjelp steg={n} bank={p.bank} apen={p.hjelp && n === forsteTomme} />
      {barn}
    </section>
  );

  return (
    <div ref={topp} className="g-kortside">
      {status === "levert" && sensor && <Resultatpanel {...p} sensor={sensor} forsok={forsok} vekt={d.vekt ?? 5} endret={endret} onFerdig={() => router.refresh()} />}
      {status === "levert" && forsok >= maks ? null : (
        <>
          <div className="g-frem"><div className="g-fremlinje" role="progressbar" aria-valuemin={0} aria-valuemax={9} aria-valuenow={ferdig.filter(Boolean).length} aria-label="Ferdige deler">{ferdig.map((x, i) => <a key={i} href={`#del-${i + 1}`} className={x ? "ok" : ""} aria-label={`Del ${i + 1}${x ? ", ferdig" : ""}`} />)}</div>
            <span>{ferdig.filter(Boolean).length} av 9 deler ferdig{status === "utkast" ? (lagret === "lagrer" ? " · lagrer …" : lagret === "lagret" ? " · lagret" : lagret === "feil" ? " · ble ikke lagret, prøver igjen når du skriver" : "") : endret ? " · endringene er ikke levert ennå" : ""}</span></div>

          {steg(1, "Forretningsmodell", "11", <>
            <fieldset className="g-typer" disabled={last}><legend>Hva slags selskap er det? <Kap id="32" kort /></legend>
              <div className="g-metoder">{TYPER.map((x) => <label key={x.id} className={d.type === x.id ? "on" : ""}><input type="radio" name="type" checked={d.type === x.id} onChange={() => sett({ type: x.id })} /><b>{x.navn}</b><span>{x.kort}</span></label>)}</div></fieldset>
            <Tekst id="modell" mal={MAL.modell} navn="Hvordan tjener selskapet penger, og hva er konkurransefortrinnet?" hjelp="Skriv hvem kundene er, hva de betaler for, og hva som hindrer andre i å ta dem. Omtrent tre setninger." v={d.modell} min={MIN.modell} rader={4} last={last} sett={(s) => sett({ modell: s })} /></>)}

          {steg(2, "Regnskapet", "9", <>
            <p className="g-hjelp">Tallene er hentet automatisk. Skriv hva de betyr, og hvorfor de er som de er.</p>
            {p.tallIds.map((id) => { const t = T(id); return (
              <div key={id} className="g-tallrad">
                <div><b>{TALLORD[id] ? <Ord id={TALLORD[id]} tekst={t?.navn ?? id} /> : t?.navn ?? id}</b><span className="m">{t ? vis(t.v, t.enhet, p.valuta) : "–"}</span>{t && t.hist.length > 1 && <small>{t.hist.slice(-4).map((h) => `${h.p}: ${vis(h.v, t.enhet, p.valuta)}`).join(" · ")}</small>}{t && <small>{t.les}</small>}</div>
                <Tekst id={`tall-${id}`} mal={MAL.tall} navn={`Kommentar til ${(t?.navn ?? id).replace(/^(Omsetning|Avkastning|Fri|Netto|Egenkapital|Utbytte|Gjeld|Vekst)/, (x) => x.toLowerCase())}`} v={d.tall?.[id]} min={MIN.tall} rader={2} last={last} sett={(s) => sett({ tall: { ...d.tall, [id]: s } })} />
              </div>); })}
          </>)}

          {steg(3, "Varseltegn", "9a", varsler.length ? <>
            <ul className="g-varsler">{varsler.map((x) => <li key={x.id}><b>{x.navn}</b> {x.tekst} <Kap id={x.kap} kort /></li>)}</ul>
            <Tekst id="varsel" mal={MAL.varsel} navn="Hva er forklaringen på disse?" hjelp="Kommenter hvert varseltegn. Finner du ikke svaret i rapporten, skriv det." v={d.varsel} min={MIN.varsel} last={last} sett={(s) => sett({ varsel: s })} />
          </> : <p className="g-hjelp">Den automatiske sjekken fant ingen varseltegn. Det betyr ikke at det ikke finnes noen, så se gjennom rapporten likevel.</p>)}

          {steg(4, "Verdien", "31", <>
            <div className="g-metoder" role="radiogroup" aria-label="Metode">{METODER.map((x) => { const laast = x.niva > p.niva; return <label key={x.id} className={`${v.metode === x.id ? "on" : ""}${laast ? " laast" : ""}`}><input type="radio" name="metode" disabled={laast || last} checked={v.metode === x.id} onChange={() => sett({ verdi: grunn(p, x.id) })} /><b>{x.navn}{laast ? " (nivå 2)" : ""}</b><span>{x.kort}</span></label>; })}</div>
            <Forutsetninger v={v} g={p.g} sett={settV} />
            <Scenarioer v={v} g={p.g} settS={settS} settV={settV} per={r.per} kurs={p.kurs} />
            <div className="g-verdi">
              <div><span>Vektet verdi per aksje</span><b className="m">{r.snitt === null ? "–" : `${fk(r.snitt)} kr`}</b></div>
              <div><span>Kursen nå</span><b className="m">{fk(p.kurs)} kr</b></div>
              <div><span>Sikkerhetsmargin</span><b className="m">{r.margin === null ? "–" : r.margin < -999 ? "under −999 %" : prosent(r.margin)}</b><small>{r.margin === null ? "Fyll ut scenarioene" : r.margin >= p.regler.minMargin ? `Over regelen din på ${p.regler.minMargin} %` : `Under regelen din på ${p.regler.minMargin} %`}</small></div>
            </div>
            <Ekstra v={v} g={p.g} kurs={p.kurs} bank={p.bank} />
            {v.metode !== "vekst" && (T("pe")?.v ?? 0) > 0 && <details className="g-ekstra" open={d.fv?.g !== undefined}><summary>Hva kan du vente å tjene? (frivillig) <Kap id="31" kort /></summary>
              <Avkastning peNa={T("pe")!.v!} utbytte={T("dy")?.v ?? 0} historisk={T("epsc")?.v ?? null} analytiker={p.g.analytiker} krav={v.krav || KRAV} start={d.fv} last={last} sett={(fv) => sett({ fv })} /></details>}
            <Tekst id="verdiTekst" mal={MAL.verdiTekst} navn="Hvorfor er forutsetningene rimelige?" hjelp="Sammenlign med det selskapet har klart før, hva ledelsen sier, og analytikernes anslag med 30 % kutt." v={d.verdiTekst} min={MIN.verdiTekst} last={last} sett={(s) => sett({ verdiTekst: s })} />
          </>)}

          {steg(5, "Sammenligning", "22", <>
            <label className="g-blokk" htmlFor="konk">Velg en konkurrent
              <select id="konk" value={d.konkurrent ?? ""} disabled={last} onChange={(e) => sett({ konkurrent: e.target.value })}><option value="">Velg selskap</option>
                <optgroup label="Nærmest i bransje og størrelse">{p.naere.map((x) => <option key={x.symbol} value={x.symbol}>{x.navn}</option>)}</optgroup>
                <optgroup label="Alle andre">{p.alle.filter((x) => x.symbol !== p.symbol && !p.naere.some((y) => y.symbol === x.symbol)).map((x) => <option key={x.symbol} value={x.symbol}>{x.navn}</option>)}</optgroup></select></label>
            {konk && <div className="g-rull"><table className="g-tab"><thead><tr><th>Nøkkeltall</th><th className="t-h">{p.navn}</th><th className="t-h">{p.naere.find((x) => x.symbol === d.konkurrent)?.navn}</th></tr></thead><tbody>{(p.bank ? ["pe", "pb", "roe", "ekandel", "omsv", "dy"] : ["pe", "evebitda", "ebitm", "roic", "omsv", "ngebitda"]).map((id) => { const t = T(id); return t ? <tr key={id}><td>{t.navn}</td><td className="t-h m">{vis(t.v, t.enhet)}</td><td className="t-h m">{vis(konk[id] ?? null, t.enhet)}</td></tr> : null; })}</tbody></table></div>}
            {d.konkurrent && !konk && <p className="g-hjelp">Se tallene på <a href={`/spill/aksje/${d.konkurrent}`} target="_blank" rel="noopener">selskapssiden</a>.</p>}
            <Tekst id="konkurrentTekst" mal={MAL.konkurrentTekst} navn="Hvorfor er de priset ulikt?" v={d.konkurrentTekst} min={MIN.konkurrentTekst} last={last} sett={(s) => sett({ konkurrentTekst: s })} />
          </>)}

          {steg(6, "Hva kan gå galt?", "25", <>
            <p className="g-hjelp">Tenk deg at det har gått ett år, og aksjen har falt 40 %. Hva skjedde?</p>
            <Tekst id="grunn1" mal={MAL.grunn1} navn="Den mest sannsynlige grunnen" v={d.grunn1} min={MIN.grunn} rader={2} last={last} sett={(s) => sett({ grunn1: s })} />
            <Tekst id="grunn2" mal={MAL.grunn2} navn="En helt annen grunn" v={d.grunn2} min={MIN.grunn} rader={2} last={last} sett={(s) => sett({ grunn2: s })} />
          </>)}

          {steg(7, "Sannsynlighet", "25", <>
            <p className="g-hjelp">Hvor sikker er du på at aksjen slår OSEBX, med utbytte? 50 % betyr at du ikke vet. Mellom 45 og 65 % er vanlig for en god analyse.</p>
            {([["p91", "De neste 3 månedene"], ["p365", "De neste 12 månedene"]] as const).map(([k, n]) => (
              <label key={k} className="g-skyv" htmlFor={k}>{n}<input id={k} type="range" min={1} max={99} value={d[k] ?? 50} disabled={last} onChange={(e) => sett({ [k]: Number(e.target.value) })} /><b className="m">{d[k] ? `${d[k]} %` : "–"}</b></label>
            ))}
            <Tekst id="pTekst" mal={MAL.pTekst} navn="Hvorfor akkurat disse tallene?" v={d.pTekst} min={MIN.pTekst} rader={2} last={last} sett={(s) => sett({ pTekst: s })} />
          </>)}

          {steg(8, "Salgsregel", "25", <>
            <Tekst id="salg" mal={MAL.salg} navn="Når selger du?" hjelp="Skriv noe som kan sjekkes i selskapet: at ROIC eller marginen faller, at fortrinnet svekkes, eller at kursen krever urimelig høy vekst. At kursen har steget, er ikke en grunn." v={d.salg} min={MIN.salg} rader={2} last={last} sett={(s) => sett({ salg: s })} />
            <div className="g-felter"><label>Vurder på nytt under (kr)<Tallfelt navn="Vurder på nytt under, kroner" v={d.under} sett={(x) => sett({ under: x ?? null })} /></label><label>Vurder på nytt over (kr)<Tallfelt navn="Vurder på nytt over, kroner" v={d.over} sett={(x) => sett({ over: x ?? null })} /></label></div>
            <p className="g-hjelp">Kursen er {fk(p.kurs)} kr nå. Når den når en av grensene, spør spillet deg hva du vil gjøre. Det selger aldri for deg.</p>
          </>)}

          {steg(9, "Størrelse", "25", <>
            <label className="g-skyv" htmlFor="vekt">Andel av kontoen<input id="vekt" type="range" min={1} max={MAKS_VEKT} value={d.vekt ?? 5} disabled={last} onChange={(e) => sett({ vekt: Number(e.target.value) })} /><b className="m">{d.vekt ? `${d.vekt} %` : "–"}</b></label>
            <p className="g-hjelp">Compounding Quality starter med 3–6 %, mest der kvaliteten er høyest. Vinnere får vokse videre av seg selv.</p>
            {(d.vekt ?? 0) > p.regler.maksVekt && <p className="g-advarsel">Over regelen din på {p.regler.maksVekt} %.</p>}
            <Tekst id="vektTekst" mal={MAL.vektTekst} navn="Hvorfor denne størrelsen?" v={d.vektTekst} min={MIN.vektTekst} rader={2} last={last} sett={(s) => sett({ vektTekst: s })} />
          </>)}

          <div className="g-lever">
            {vismangler && !klar && <div className="g-advarsel" role="alert"><b>Dette mangler</b><ul>{m.map((x, i) => <li key={i}><a href={`#del-${x.steg}`}>Del {x.steg}</a>: {x.tekst}</li>)}</ul></div>}
            {feil && <p className="g-feil" role="alert">{feil}</p>}
            <button type="button" className="g-knapp stor" disabled={sender} onClick={lever}>{sender ? "Sensoren leser kortet …" : status === "levert" ? `Lever på nytt (forsøk ${forsok + 1} av ${maks})` : "Lever til sensoren"}</button>
            <p className="g-hjelp">{klar ? "Kortet er klart." : `${m.length} ting gjenstår.`} Du kan levere høyst {maks} ganger. {p.modus === "prove" ? `Du trenger ${GOD_BESLUTNING} av 10 poeng for å bestå.` : "Kortet låses når du kjøper eller står over."}</p>
          </div>
        </>
      )}
    </div>
  );
}

/** Tallene som hentes automatisk når du bytter metode. Beløp i millioner. */
function grunn(p: Props, metode: Metode): Verdsettelse {
  const g = p.g, mill = (x: number | null) => rund(x === null ? null : x / 1e6, 1);
  const f = { metode, krav: KRAV, langsiktig: EVIG, ...(metode === "vekst" ? { ar: 10, utbytte: rund(g.dps, 2) } : {}), netto: mill(g.netto), aksjer: mill(g.aksjer), fx: g.fx ?? 1, start: metode === "vekst" ? rund(g.eps, 2) : metode === "bank" ? rund(g.bvps, 2) : metode === "utvidet" ? mill(g.omsetning) : mill(g.fcf), marginNa: rund(g.margin, 1), skatt: rund(g.skatt ?? 22, 0), salgKapital: g.omsetning && g.kapital && g.kapital > 0 ? rund(g.omsetning / g.kapital, 2) : 1 };
  return { ...f, scenarier: { svak: {}, normal: {}, sterk: {} }, vekter: { svak: 25, normal: 50, sterk: 25 } };
}

function Forutsetninger({ v, g, sett }: { v: Verdsettelse; g: Grunntall; sett: (x: Partial<Verdsettelse>) => void }) {
  const F = (navn: string, k: keyof Verdsettelse, enhet: string, hjelp?: string) => <label key={k}>{navn}<Tallfelt navn={navn} v={v[k] as number} enhet={enhet} sett={(x) => sett({ [k]: x })} />{hjelp && <small>{hjelp}</small>}</label>;
  const val = g.valuta === "NOK" ? "mill. kr" : `mill. ${g.valuta}`;
  const felt: React.ReactNode[] = [];
  if (v.metode === "dcf") felt.push(F("Fri kontantstrøm nå", "start", val, "Siste 12 måneder. Juster hvis året var uvanlig."));
  if (v.metode === "utvidet") felt.push(F("Omsetning nå", "start", val), F("EBIT-margin nå", "marginNa", "%"), F("Skattesats", "skatt", "%", g.skatt && g.skatt > 40 ? "Høy skatt er vanlig for oljeselskaper." : undefined), F("Omsetning per krone kapital", "salgKapital", "x", "Hvor mye salg én ny krone gir."));
  if (v.metode === "bank") felt.push(F("Bokført verdi per aksje", "start", g.valuta === "NOK" ? "kr" : g.valuta));
  const enh = g.valuta === "NOK" ? "kr" : g.valuta;
  if (v.metode === "vekst") felt.push(F("Resultat per aksje nå", "start", enh, "Siste 12 måneder. Bruk et normalt år."), F("Utbytte per aksje", "utbytte", enh, "Ta bort ekstraordinært utbytte."), F("Antall år", "ar", "år", "5 eller 10."), F("Avkastningen du krever", "krav", "%", `Alltid ${KRAV} % hos Compounding Quality.`));
  if (v.metode === "dcf" || v.metode === "utvidet" || v.metode === "bank") felt.push(F("Avkastningskrav", "krav", "%", `Alltid ${KRAV} % hos Compounding Quality.`), F("Vekst etter år 10", "langsiktig", "%", `${EVIG} %, som verdensøkonomien. Aldri høyere.`));
  if (v.metode !== "vekst" && v.metode !== "pe" && v.metode !== "bank") felt.push(F("Netto gjeld", "netto", val, "Minus betyr netto kontanter."), F("Antall aksjer", "aksjer", "mill."));
  return <>{felt.length > 0 && <div className="g-felter g-forut">{felt}</div>}{g.valuta !== "NOK" && <p className="g-hjelp">Regnskapet er i {g.valuta}. Svaret regnes om til kroner med kurs {nf(v.fx, 2)}.</p>}</>;
}

function Scenarioer({ v, g, settS, settV, per, kurs }: { kurs: number; v: Verdsettelse; g: Grunntall; settS: (n: Navn, x: Partial<Scenario>) => void; settV: (x: Partial<Verdsettelse>) => void; per: Record<Navn, number | null> }) {
  const val = g.valuta === "NOK" ? "kr" : g.valuta;
  const rad = (navn: string, k: keyof Scenario, enhet: string, hint: string) => <tr key={k}><th scope="row">{navn}<small>{hint}</small></th>{SC.map((s) => <td key={s.id}><Tallfelt navn={`${navn}, ${s.navn.toLowerCase()}`} enhet={enhet} v={v.scenarier[s.id][k]} sett={(x) => settS(s.id, { [k]: x })} /></td>)}</tr>;
  const t = (x: number | null, d = 1) => (x === null ? "ukjent" : nf(x, d));
  const an = g.analytiker !== null ? ` Analytikerne venter ${t(g.analytiker)} % neste år, ${t(g.analytiker * KUTT)} % etter 30 % kutt.` : "";
  const rader = v.metode === "vekst" ? [rad("Vekst i resultat per aksje, i året", "vekst", "%", `Siste tre år ${t(g.epsc)} % i året.${an}`), rad("P/E til slutt", "multippel", "x", `P/E nå er ${t(g.pe)}. Bruk ikke høyere enn det.`)]
    : v.metode === "pe" ? [rad("Resultat per aksje", "tall", val, `Siste 12 mnd ${t(g.eps, 2)}, ventet neste år ${t(g.epsNeste, 2)}`), rad("P/E", "multippel", "x", "Hva er normalt i bransjen?")]
    : v.metode === "evebitda" ? [rad("EBITDA", "tall", "mill.", `Siste 12 mnd ${t(g.ebitda === null ? null : g.ebitda / 1e6, 0)} mill. ${g.valuta}`), rad("EV/EBITDA", "multippel", "x", "Hva er normalt i bransjen?")]
    : v.metode === "bank" ? [rad("ROE over tid", "roe", "%", `Nå ${t(g.roe)} %`)]
    : [rad("Vekst per år, år 1–5", "vekst", "%", `Omsetningen har vokst ${t(g.vekst)} % i året siste tre år`), ...(v.metode === "utvidet" ? [rad("EBIT-margin fra år 5", "margin", "%", `Nå ${t(g.margin)} %`)] : [])];
  const sum = v.vekter.svak + v.vekter.normal + v.vekter.sterk;
  return (
    <div className="g-rull"><table className="g-sc"><thead><tr><th><span className="g-skjult">Forutsetning</span></th>{SC.map((s) => <th key={s.id}>{s.navn}</th>)}</tr></thead>
      <tbody>{rader}
        <tr><th scope="row">Sannsynlighet<small>{sum === 100 ? "Til sammen 100 %" : `Til sammen ${nf(sum)} %, regnes om til 100`}</small></th>{SC.map((s) => <td key={s.id}><Tallfelt navn={`Sannsynlighet, ${s.navn.toLowerCase()}`} enhet="%" v={v.vekter[s.id]} sett={(x) => settV({ vekter: { ...v.vekter, [s.id]: Math.max(0, x ?? 0) } })} /></td>)}</tr>
        {v.metode === "vekst" && <tr><th scope="row">Avkastning i året<small>Hvis du kjøper til {fk(kurs)} kr</small></th>{SC.map((s) => { const a = vekstAvkastning(v, v.scenarier[s.id], kurs); return <td key={s.id} className="m">{a === null ? "–" : prosent(a)}</td>; })}</tr>}
        <tr className="g-sum"><th scope="row">{v.metode === "vekst" ? `Verdi per aksje med ${nf(v.krav, v.krav % 1 ? 1 : 0)} % krav` : "Verdi per aksje"}</th>{SC.map((s) => <td key={s.id} className="m">{per[s.id] === null ? "–" : `${fk(per[s.id])} kr`}</td>)}</tr>
      </tbody></table></div>
  );
}

/** Omvendt DCF og følsomhet: hva må være sant, og hvor mye svinger svaret? */
function Ekstra({ v, g, kurs, bank }: { v: Verdsettelse; g: Grunntall; kurs: number; bank: boolean }) {
  const j = g.justert, krav = v.krav || KRAV, evig = v.metode === "vekst" || v.metode === "pe" || v.metode === "evebitda" ? EVIG : v.langsiktig || EVIG;
  const brukt = j && j.justert > 0 ? j.justert : g.fcf;
  const o = !bank && brukt && brukt > 0 && g.aksjer && g.fx ? omvendt({ fcf: brukt, krav, langsiktig: evig, aksjer: g.aksjer, fx: g.fx, kurs }) : null;
  const n = v.scenarier.normal;
  const ta = sluttandel(v, n);
  let tab: { rad: string; kol: string; r: string[]; k: string[]; c: (number | null)[][] } | null = null;
  if (verdi(v, n) !== null) {
    if (v.metode === "vekst") { const a = [-3, 0, 3], b = [-2, 0, 2]; tab = { rad: "P/E til slutt", kol: "Vekst", r: a.map((x) => nf(n.multippel! + x, 1)), k: b.map((x) => prosent(n.vekst! + x)), c: a.map((x) => b.map((y) => verdi(v, { ...n, multippel: Math.max(1, n.multippel! + x), vekst: n.vekst! + y }))) }; }
    else if (v.metode === "pe" || v.metode === "evebitda") { const a = [0.8, 1, 1.2], b = [-2, 0, 2]; tab = { rad: v.metode === "pe" ? "Resultat" : "EBITDA", kol: "Multippel", r: a.map((x) => (x === 1 ? "som normalt" : `${x > 1 ? "+" : "−"}20 %`)), k: b.map((x) => nf(n.multippel! + x, 1)), c: a.map((x) => b.map((y) => verdi(v, { ...n, tall: n.tall! * x, multippel: n.multippel! + y }))) }; }
    else { const a = [-1, 0, 1], b = [-2, 0, 2], kk = v.metode === "bank" ? "roe" : "vekst"; tab = { rad: "Avkastningskrav", kol: v.metode === "bank" ? "ROE" : "Vekst", r: a.map((x) => prosent(v.krav + x)), k: b.map((x) => prosent((n[kk] ?? 0) + x)), c: a.map((x) => b.map((y) => verdi({ ...v, krav: v.krav + x }, { ...n, [kk]: (n[kk] ?? 0) + y }))) }; }
  }
  // Avkastningen på nye investeringer: EBIT-margin etter skatt ganger omsetning per krone kapital
  const ny = v.metode === "utvidet" && n.margin !== undefined && v.skatt !== undefined && v.salgKapital ? n.margin * (1 - v.skatt / 100) * v.salgKapital : null;
  if (o === null && !tab) return null;
  return (
    <div className="g-ekstra">
      {o !== null && <><p><b>Omvendt DCF: kursen krever {prosent(o)} vekst i året i ti år.</b> Så mye må den frie kontantstrømmen vokse for at du skal få {prosent(krav)} i året, med {prosent(evig)} vekst etterpå.{g.vekst !== null ? ` Omsetningen har vokst ${prosent(g.vekst)} i året siste tre år` : ""}{g.epsc !== null ? `${g.vekst !== null ? ", og r" : " R"}esultatet per aksje ${prosent(g.epsc)}` : ""}{g.vekst !== null || g.epsc !== null ? "." : ""} Er kravet høyere enn det du tror på, ser aksjen dyr ut. <Kap id="31" kort /></p>
        {j && (j.sbc > 0 || j.vekstcapex > 0) && <p className="g-hjelp">Kontantstrømmen er justert.{j.sbc > 0 ? ` Aksjer til ansatte (${nf(j.sbc / 1e6)} mill.) er trukket fra.` : ""}{j.vekstcapex > 0 ? ` Investeringer utover avskrivningene (${nf(j.vekstcapex / 1e6)} mill.) er regnet som vekst og lagt til.` : ""}</p>}</>}
      {ny !== null && <p><b>Nye investeringer gir {prosent(ny)} avkastning.</b> {ny < v.krav ? `Det er lavere enn kravet på ${prosent(v.krav)}, så mer vekst gjør aksjen mindre verdt.` : `Det er høyere enn kravet på ${prosent(v.krav)}, så vekst skaper verdi.`} <Kap id="13" kort /></p>}
      {ta !== null && <p><b>{prosent(ta, 0)}</b> av verdien i normalscenarioet ligger etter år 10. <Kap id="19" kort /></p>}
      {tab && <details><summary>Hvor følsomt er normalscenarioet?</summary><div className="g-rull"><table className="g-tab"><thead><tr><th>{tab.rad} \ {tab.kol}</th>{tab.k.map((x, i) => <th key={i} className="t-h">{x}</th>)}</tr></thead><tbody>{tab.c.map((rr, i) => <tr key={i}><td>{tab!.r[i]}</td>{rr.map((x, j) => <td key={j} className={`t-h m${i === 1 && j === 1 ? " midt" : ""}`}>{x === null ? "–" : `${fk(x)} kr`}</td>)}</tr>)}</tbody></table></div></details>}
    </div>
  );
}

function Resultatpanel(p: Props & { vekt: number; endret: boolean; onFerdig: () => void }) {
  const s = p.sensor!;
  const [svar, setSvar] = useState(p.svarMot ?? "");
  const [svart, setSvart] = useState((p.svarMot ?? "").length >= MIN.svarMot);
  const [valg, setValg] = useState<"" | "kjøp" | "stå over">("");
  const [feil, setFeil] = useState("");
  const [opptatt, setOpptatt] = useState(false);
  const gjor = async (f: () => Promise<unknown>) => { setFeil(""); setOpptatt(true); try { await f(); } catch (e) { setFeil(feiltekst(e)); } finally { setOpptatt(false); } };
  return (
    <section className="g-boks g-resultat" aria-labelledby="res-t">
      <div className="g-reshode"><div><h2 id="res-t">Sensoren gir kortet {s.sum} av 10</h2><p>{p.forsok > 1 && p.forste !== null && p.forste !== s.sum ? `Første forsøk fikk ${p.forste}. ` : ""}Poengene gjelder hvor god analysen er, ikke om aksjen er et godt kjøp.{s.kilde === "regler" ? " KI-en svarte ikke, så kortet er vurdert med faste regler. Da er 8 poeng det høyeste." : ""}</p></div></div>
      <SensorListe s={s} />
      <div className="g-mot"><h3>Det sterkeste argumentet mot deg</h3><p>{s.motargument}</p>
        {svart ? <p className="g-svar"><b>Svaret ditt:</b> {svar} <button type="button" className="g-lenke" onClick={() => setSvart(false)}>Endre</button></p> : <>
          <Tekst id="svarmot" navn="Hva svarer du?" v={svar} min={MIN.svarMot} rader={2} sett={setSvar} />
          <button type="button" className="g-knapp to" disabled={opptatt || svar.trim().length < MIN.svarMot} onClick={() => gjor(async () => { await send({ type: "svarmot", id: p.id, tekst: svar }); setSvart(true); })}>Lagre svaret</button></>}
      </div>
      {p.modus === "prove" && (s.sum >= GOD_BESLUTNING ? <div className="g-bestem"><h3>Du har bestått sluttprøven</h3><p>Resten av spillet er åpent.</p><p><Link className="g-knapp" href="/spill">Gå til spillet</Link></p></div>
        : <div className="g-bestem"><h3>Du mangler {GOD_BESLUTNING - s.sum} poeng</h3><p>Start med delene som fikk 0 poeng, og svar på hullene sensoren fant. Du har {PROVEFORSOK - p.forsok} forsøk igjen på dette kortet.</p><p><a className="g-knapp" href="#del-1">Rett kortet</a></p></div>)}
      {(p.modus === "vent" || p.modus === "bestatt") && <div className="g-bestem"><h3>{p.modus === "bestatt" ? "Sluttprøven er bestått" : "Ingen sesong er i gang"}</h3><p>{p.modus === "bestatt" ? "Hele spillet er åpent. " : ""}Start sesongen, så kan du kjøpe eller stå over med dette kortet.</p><p><Link className="g-knapp" href="/spill">Gå til sesongen</Link></p></div>}
      {svart && p.modus === "vanlig" && (
        <div className="g-bestem"><h3>Bestem deg</h3>
          {p.endret && <p className="g-advarsel">Du har endret kortet etter at det ble levert. Lever på nytt hvis endringene skal telle.</p>}
          <div className="g-knapper"><button type="button" className={`g-knapp${valg === "kjøp" ? "" : " to"}`} aria-pressed={valg === "kjøp"} onClick={() => setValg("kjøp")}>Kjøp</button><button type="button" className={`g-knapp${valg === "stå over" ? "" : " to"}`} aria-pressed={valg === "stå over"} onClick={() => setValg("stå over")}>Stå over</button>{p.forsok < KORTFORSOK && <a className="g-knapp to" href="#del-1">Forbedre kortet</a>}</div>
          {valg === "kjøp" && <OrdrePanel symbol={p.symbol} navn={p.navn} side="kjøp" kurs={p.kurs} nav={p.nav} forslagPct={p.vekt} kortId={p.id} apen={p.apen} />}
          {valg === "stå over" && <div className="g-boks"><p>Kortet låses. Anslagene dine måles likevel mot fasit etter 3 og 12 måneder, så du ser om det var riktig å la være.</p><button type="button" className="g-knapp" disabled={opptatt} onClick={() => gjor(async () => { await send({ type: "staover", id: p.id }); p.onFerdig(); })}>Lås kortet og stå over</button></div>}
        </div>
      )}
      {feil && <p className="g-feil" role="alert">{feil}</p>}
    </section>
  );
}

export function SensorListe({ s }: { s: Sensor }) {
  return (
    <div className="g-sensor">
      <ul className="g-krit">{KRITERIER.map((k) => <li key={k.id}><span>{k.navn}</span><span className="g-maler" role="img" aria-label={`${nf(s.poeng[k.id], s.poeng[k.id] % 1 ? 1 : 0)} av 2`}><i style={{ width: `${(s.poeng[k.id] / 2) * 100}%` }} /></span><b className="m">{nf(s.poeng[k.id], s.poeng[k.id] % 1 ? 1 : 0)}/2</b><small>{k.sporsmal}</small></li>)}</ul>
      {s.bra && <p className="g-bra"><b>Bra:</b> {s.bra}</p>}
      {s.hull.length > 0 && <><h3>Hull å tette</h3><ul className="g-hull">{s.hull.map((h, i) => <li key={i}><b>{KRITERIER.find((k) => k.id === h.krit)?.navn}.</b> {h.tekst} <Kap id={h.kap} /></li>)}</ul></>}
    </div>
  );
}
