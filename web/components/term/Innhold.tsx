"use client";

// Det som er spesielt for enkelte paneler. Alle andre paneler er en vanlig tabell.
import Link from "next/link";
import { useEffect, useState } from "react";
import AskBox from "@/components/AskBox";
import Markdown from "@/components/Markdown";
import ReadAloud from "@/components/ReadAloud";
import { FELT, FILTEREKSEMPLER } from "@/lib/term/eqs";
import { erPanel, GRUPPER, KOMMANDOER } from "@/lib/term/kommandoer";
import { finnInstrument } from "@/lib/term/parse";
import type { PanelT, Svar } from "@/lib/term/typer";
import { celle, klokke, medFortegn, naar, tall } from "@/lib/term/vis";
import { treemap } from "@/lib/treemap";
import Kursgraf, { type GrafData } from "./Kursgraf";
import { useLager } from "./Lager";
import Linjer, { FARGER, type Serie } from "./Linjer";
import Tabell, { Smaagraf, useBredde, useMobil } from "./Tabell";

export type Del = { p: PanelT; svar: Svar; endre: (x: Partial<PanelT>) => void; hent: () => void; full: boolean };
const talletAv = (x: string) => { const v = Number(x.replace(/[\s\u00a0]/g, "").replace("−", "-").replace(",", ".")); return x.trim() && Number.isFinite(v) ? v : null; };

// ---------- IMAP ----------
type Felt = { id: string; ticker: string; name: string; size: number; change: number | null };
const varme = (c: number | null, s: number) => { if (c === null) return "#1c1f24"; const x = c / s; return x >= 1 ? "#0f7a4f" : x >= 0.33 ? "#145c3e" : x > 0.03 ? "#1a3f31" : x > -0.03 ? "#25282d" : x > -0.33 ? "#4a1f22" : x > -1 ? "#7a2226" : "#a3242a"; };
function Varmekart({ svar, full }: Del) {
  const l = useLager(), mobil = useMobil(), [ref, B] = useBredde<HTMLDivElement>(), e = svar.ekstra as { skala: number; felt: Felt[] } | undefined;
  if (!e?.felt.length) return <p className="tz-tom">{svar.tom}</p>;
  const c = treemap([...e.felt].sort((a, b) => b.size - a.size).slice(0, mobil && !full ? 28 : 60));
  return (
    <div className="tz-kartboks">
      <div className="tz-kart" ref={ref} role="group" aria-label="Varmekart. Trykk på en aksje for å åpne den." style={full ? { height: "70vh" } : undefined}>
        {c.map((x) => { const a = x.w * x.h, px = (x.w / 100) * B, py = (x.h / 100) * (full ? 600 : 360), fs = a > 220 && px > 60 ? 14 : px > 46 ? 12 : 10; return (
          <button type="button" key={x.id} title={`${x.name}: ${x.change === null ? "mangler" : medFortegn(x.change)}`} aria-label={`${x.name}, ${x.change === null ? "endring mangler" : medFortegn(x.change)}`} onClick={() => l.kjor({ t: "selskap", s: x.id })} style={{ left: `${x.x}%`, top: `${x.y}%`, width: `${x.w}%`, height: `${x.h}%`, background: varme(x.change, e.skala) }}>
            {px > x.ticker.length * fs * 0.62 + 4 && py > 15 && <b style={{ fontSize: fs }}>{x.ticker}</b>}{px > 48 && py > 32 && x.change !== null && <span style={{ fontSize: fs > 12 ? 12 : 10.5 }}>{medFortegn(x.change)}</span>}
          </button>); })}
      </div>
      <div className="tz-skala" aria-hidden="true"><span>−{e.skala} %</span>{["#a3242a", "#7a2226", "#4a1f22", "#25282d", "#1a3f31", "#145c3e", "#0f7a4f"].map((x) => <i key={x} style={{ background: x }} />)}<span>+{e.skala} %</span></div>
    </div>
  );
}

// ---------- FXC ----------
function Omregner({ nok }: { nok: Record<string, number | null> }) {
  const [b, setB] = useState("100"), [fra, setFra] = useState("USD"), [til, setTil] = useState("NOK"), v = talletAv(b), a = nok[fra], c = nok[til];
  const k = Object.keys(nok).filter((x) => nok[x]);
  const S = ({ v, sett, n }: { v: string; sett: (x: string) => void; n: string }) => <select value={v} onChange={(e) => sett(e.target.value)} aria-label={n}>{k.map((x) => <option key={x}>{x}</option>)}</select>;
  if (k.length < 2) return null;
  return <div className="tz-skjema"><input inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} aria-label="Beløp" style={{ width: 92 }} />{S({ v: fra, sett: setFra, n: "Fra" })}<button type="button" className="tz-kn" onClick={() => { setFra(til); setTil(fra); }} aria-label="Bytt om">⇄</button>{S({ v: til, sett: setTil, n: "Til" })}<output aria-live="polite">{v !== null && a && c ? `= ${tall((v * a) / c, 2)} ${til}` : "Skriv et beløp"}</output></div>;
}

// ---------- EQS ----------
function Sok({ p, svar, endre }: Del) {
  const gj = (svar.ekstra as { filter?: string })?.filter ?? p.a ?? "", [q, setQ] = useState(gj), [vis, setVis] = useState(false);
  useEffect(() => setQ(gj), [gj]);
  const grupper = [...new Set(FELT.map((f) => f.gruppe))];
  return (
    <div className="tz-sok">
      <form className="tz-skjema" onSubmit={(e) => { e.preventDefault(); if (q.trim()) endre({ a: q.trim() }); }}><input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter" spellCheck={false} placeholder="ROIC > 15 og P/E < 20" style={{ flex: 1, minWidth: 180 }} /><button type="submit" className="tz-kn hoved">Søk</button></form>
      <div className="tz-brikker">{FILTEREKSEMPLER.map((x) => <button type="button" key={x} aria-pressed={x === gj} onClick={() => endre({ a: x })}>{x}</button>)}<button type="button" aria-expanded={vis} onClick={() => setVis(!vis)}>{vis ? "Skjul ordene" : "Hva kan jeg søke på?"}</button></div>
      {vis && <div className="tz-ordliste">{grupper.map((g) => <p key={g}><b>{g}:</b> {FELT.filter((f) => f.gruppe === g).map((f) => f.navn).join(", ")}</p>)}<p>Bruk &lt;, &gt;, «over» eller «under», og sett sammen med «og» eller «eller». Du kan også skrive <b>sektor = energi</b>. Markedsverdien er i milliarder kroner.</p></div>}
    </div>
  );
}

// ---------- COMP ----------
function Sammenlign({ svar, endre, full }: Del) {
  const l = useLager(), e = svar.ekstra as { valgt: { s: string; kode: string; navn: string }[]; serier: { navn: string; pkt: [string, number][] }[] } | undefined, [q, setQ] = useState(""), [feil, setFeil] = useState("");
  if (!e) return null;
  const dager = [...new Set(e.serier.flatMap((s) => s.pkt.map((x) => x[0])))].sort(), serier: Serie[] = e.serier.map((s) => { const m = new Map(s.pkt); let f: number | null = null; return { navn: s.navn, v: dager.map((d) => (f = m.get(d) ?? f)) }; });
  const sett = (x: string[]) => endre({ a: x.join(",") });
  const legg = () => { const i = finnInstrument(q, l.inst), s = i?.s ?? (/^[A-Za-z0-9.\-^=]{1,12}$/.test(q.trim()) ? q.trim().toUpperCase() : null); if (!s) { setFeil(`Fant ikke «${q}».`); return; } setFeil(""); setQ(""); if (!e.valgt.some((x) => x.s === s)) sett([...e.valgt.map((x) => x.s), s].slice(0, 6)); };
  const dt = (d: string) => naar(d);
  return (
    <div className="tz-komp">
      <div className="tz-brikker">{e.valgt.map((x, i) => <span key={x.s} className="tz-valgt"><i style={{ background: FARGER[i] }} aria-hidden="true" />{x.kode}{e.valgt.length > 1 && <button type="button" aria-label={`Ta bort ${x.navn}`} onClick={() => sett(e.valgt.filter((y) => y.s !== x.s).map((y) => y.s))}>×</button>}</span>)}
        {e.valgt.length < 6 && <form onSubmit={(ev) => { ev.preventDefault(); if (q.trim()) legg(); }}><input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Legg til" aria-label="Legg til aksje, indeks eller råvare" /><button type="submit" className="tz-kn">Legg til</button></form>}</div>
      {feil && <p className="tz-feil" role="alert">{feil}</p>}
      {serier.length > 0 && dager.length > 1 && <Linjer x={dager.map(dt)} serier={serier} hoyde={full ? 420 : 270} d={1} null0={100} merker={(i) => new Date(`${dager[i]}T12:00:00Z`).toLocaleDateString("nb-NO", { month: "short", year: "2-digit", timeZone: "UTC" })} navn="Utvikling der alle starter på 100" />}
      <p className="tz-merk">Alle starter på 100 den første dagen.</p>
    </div>
  );
}

// ---------- ALRT ----------
function Varsler({ p, svar, hent, full }: Del) {
  const l = useLager(), e = svar.ekstra as { s: string | null; navn: string | null; pris: number | null; sist: { tittel: string; tid: string }[] };
  const [hva, setHva] = useState(e?.s ? l.inst.find((i) => i.s === e.s)?.kode ?? e.s : ""), [type, setType] = useState("over"), [verdi, setVerdi] = useState(""), [notat, setNotat] = useState(""), [feil, setFeil] = useState(""), [opptatt, setOpptatt] = useState(false);
  useEffect(() => { if (e?.s) setHva(l.inst.find((i) => i.s === e.s)?.kode ?? e.s.replace(/\.OL$/, "")); }, [e?.s, l.inst]);
  const lag = async (ev: React.FormEvent) => {
    ev.preventDefault(); setFeil("");
    const i = finnInstrument(hva, l.inst), v = talletAv(verdi);
    if (!i) { setFeil("Fant ikke aksjen. Den må være på Oslo Børs, i watchlisten eller en indeks, valuta eller råvare vi følger."); return; }
    if (v === null) { setFeil("Skriv et tall som grense."); return; }
    setOpptatt(true);
    try { const r = await fetch("/api/term/varsler", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol: i.s, type, verdi: v, notat }) }); const j = await r.json(); if (!r.ok) setFeil(j.error ?? "Fikk ikke lagret."); else { setVerdi(""); setNotat(""); l.meld(`Varsel lagret for ${i.navn}.`); hent(); } } catch { setFeil("Fikk ikke kontakt med serveren."); } finally { setOpptatt(false); }
  };
  const slett = async (id: number) => { await fetch(`/api/term/varsler?id=${id}`, { method: "DELETE" }); hent(); };
  return (
    <>
      <form className="tz-skjema" onSubmit={lag}>
        <input value={hva} onChange={(x) => setHva(x.target.value)} placeholder="Aksje" aria-label="Aksje" list={`inst-${p.id}`} style={{ width: 110 }} /><datalist id={`inst-${p.id}`}>{l.inst.slice(0, 250).map((i) => <option key={i.s} value={i.kode}>{i.navn}</option>)}</datalist>
        <select value={type} onChange={(x) => setType(x.target.value)} aria-label="Hva varselet gjelder"><option value="over">kursen er over</option><option value="under">kursen er under</option><option value="dag">endrer seg mer enn, % på en dag</option></select>
        <input inputMode="decimal" value={verdi} onChange={(x) => setVerdi(x.target.value)} placeholder={type === "dag" ? "5" : e?.pris ? tall(e.pris, 2) : "Grense"} aria-label="Grense" style={{ width: 84 }} />
        <input value={notat} onChange={(x) => setNotat(x.target.value)} placeholder="Hvorfor? (valgfritt)" aria-label="Notat" maxLength={200} style={{ flex: 1, minWidth: 130 }} /><button type="submit" className="tz-kn hoved" disabled={opptatt}>{opptatt ? "Lagrer …" : "Lag varsel"}</button>
      </form>
      {feil && <p className="tz-feil" role="alert">{feil}</p>}
      {svar.rader.length ? <Tabell svar={svar} full={full} slett={slett} /> : <p className="tz-tom">{svar.tom}</p>}
      {e?.sist?.length > 0 && <div className="tz-sist"><b>Har slått ut</b>{e.sist.map((x) => <p key={x.tid + x.tittel}>{klokke(x.tid)} · {x.tittel}</p>)}</div>}
    </>
  );
}

// ---------- DES ----------
type Des = { pris: number | null; endring: number | null; valuta: string; d: number; status: string; tekst: string | null; ki: { kort: string; tid: string } | null; engelsk: boolean; fakta: string[]; kode: string; eier: boolean };
function Om({ svar, full }: Del) {
  const l = useLager(), e = svar.ekstra as Des | undefined, [hele, setHele] = useState(false);
  if (!e) return <p className="tz-tom">{svar.tom}</p>;
  const lang = (e.tekst?.length ?? 0) > 260;
  return (
    <>
      <div className="tz-om">
        <div className="tz-kurshode"><b className="stor">{e.pris === null ? "–" : tall(e.pris, e.d)}</b>{e.endring !== null && <span className={e.endring >= 0 ? "opp" : "ned"}>{medFortegn(e.endring, 2)} siste dag</span>}<span>{[e.valuta, e.status, e.eier ? "du eier aksjen" : ""].filter(Boolean).join(" · ")}</span></div>
        {e.ki && <p>{e.ki.kort}<small> KI, {klokke(e.ki.tid)}</small></p>}
        {e.tekst && <p lang={e.engelsk ? "en" : undefined} className={e.ki ? "dus" : undefined}>{lang && !hele ? `${e.tekst.slice(0, 240).replace(/\s+\S*$/, "")} …` : e.tekst}{lang && <> <button type="button" className="tz-lenke" onClick={() => setHele(!hele)} lang="nb">{hele ? "Vis mindre" : "Les mer"}</button></>}</p>}
        {e.fakta.length > 0 && <p className="dus">{e.fakta.join(" · ")}</p>}
        <div className="tz-brikker">{["GP", "FA", "INNS", "RAPP", "CF", "CN", "SI", "ALRT"].map((k) => <button type="button" key={k} title={KOMMANDOER.find((x) => x.kode === k)!.navn} onClick={() => l.kjor(`${e.kode} ${k}`)}>{k}</button>)}</div>
      </div>
      {svar.rader.length ? <Tabell svar={svar} full={full} /> : <p className="tz-tom">{svar.tom}</p>}
    </>
  );
}

// ---------- Renter, land, short ----------
function Kurver({ svar, full }: Del) {
  const e = svar.ekstra as { x: string[]; kurver: Serie[]; ti?: [string, number][] } | undefined;
  return <>{e && <Linjer x={e.x} serier={e.kurver.filter((k) => k.v.some((v) => v !== null))} hoyde={220} enhet=" %" punkter navn={svar.tittel} />}{e?.ti && e.ti.length > 5 && full && <><p className="tz-merk">10 års rente det siste året</p><Linjer x={e.ti.map((t) => naar(t[0]))} serier={[{ navn: "10 år", v: e.ti.map((t) => t[1]) }]} hoyde={200} enhet=" %" navn="10 års rente det siste året" /></>}<Tabell svar={svar} full={full} /></>;
}
type Siste = { navn: string; enhet: string; kilde: string; url: string; naa: [string, number]; for: [string, number] | null; serie: number[] };
const mnd = (x: string) => (/^\d{4}-\d{2}$/.test(x) ? new Date(`${x}-15T12:00:00Z`).toLocaleDateString("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" }) : x);
function Land({ svar, full }: Del) {
  const s = (svar.ekstra as { siste?: Siste[] } | undefined)?.siste ?? [];
  return <>{s.length > 0 && <ul className="tz-siste">{s.map((x) => <li key={x.navn}><span><a href={x.url} target="_blank" rel="noopener noreferrer">{x.navn}</a><small>{mnd(x.naa[0])}{x.for ? `, før det ${tall(x.for[1], 1)}` : ""}</small></span><Smaagraf v={x.serie} /><b>{tall(x.naa[1], 1)} {x.enhet === "%" ? "%" : x.enhet}</b></li>)}</ul>}<Tabell svar={svar} full={full} /></>;
}
function Short({ svar, full }: Del) {
  const e = svar.ekstra as { linje?: [string, number][] } | undefined;
  return <>{e?.linje && e.linje.length > 3 && <Linjer x={e.linje.map((t) => naar(t[0]))} serier={[{ navn: "Short", v: e.linje.map((t) => t[1]) }]} hoyde={190} enhet=" %" null0={0} navn={svar.tittel} />}{svar.rader.length ? <Tabell svar={svar} full={full} /> : <p className="tz-tom">{svar.tom}</p>}</>;
}
function Odds({ svar }: Del) {
  return <div className="tz-tabellrull"><table className="tz-t"><thead><tr>{svar.kol.map((k, i) => <th key={k.k} scope="col" className={`${i ? "r" : ""}${k.bred ? " bred" : ""}`}>{k.navn}</th>)}</tr></thead><tbody>{svar.rader.map((r) => { const m = Math.max(...svar.kol.slice(1).map((k) => Number(r[k.k] ?? 0))); return <tr key={String(r.m)}>{svar.kol.map((k, i) => { const v = Number(r[k.k] ?? 0); return <td key={k.k} className={`${i ? "r" : ""}${k.bred ? " bred" : ""}`} style={i ? { background: `rgba(245,166,35,${(v / 100) * 0.42})`, fontWeight: v === m ? 700 : undefined } : undefined}>{celle(r, k)}</td>; })}</tr>; })}</tbody></table></div>;
}

// ---------- Mine, KI og lær ----------
function Portefolje({ svar, full }: Del) {
  const e = svar.ekstra as { idag: number | null; sektor: [string, number][]; antall: number } | undefined;
  if (!svar.rader.length) return <p className="tz-tom">{svar.tom}</p>;
  return <><div className="tz-om"><div className="tz-kurshode">{e?.idag != null && <b className={`stor ${e.idag >= 0 ? "opp" : "ned"}`}>{medFortegn(e.idag, 2)}</b>}<span>siste dag · {e?.antall} aksjer</span></div>{e && e.sektor.length > 1 && <div className="tz-deler" role="img" aria-label={`Fordeling på sektorer: ${e.sektor.map(([n, v]) => `${n} ${tall(v, 0)} %`).join(", ")}`}>{e.sektor.slice(0, 6).map(([n, v], i) => <div key={n} style={{ flexGrow: v, background: FARGER[i] }} title={`${n}: ${tall(v, 0)} %`} />)}</div>}{e && e.sektor.length > 1 && <ul className="tz-tegn">{e.sektor.slice(0, 6).map(([n, v], i) => <li key={n}><i style={{ background: FARGER[i] }} />{n}<b>{tall(v, 0)} %</b></li>)}</ul>}</div><Tabell svar={svar} full={full} /></>;
}
function Kunnskap({ p, svar, endre }: Del) {
  const [q, setQ] = useState(p.a ?? ""); useEffect(() => setQ(p.a ?? ""), [p.a]);
  return <><form className="tz-skjema" onSubmit={(e) => { e.preventDefault(); endre({ a: q.trim() || undefined }); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk, for eksempel fri kontantstrøm" aria-label="Søk i kunnskapsbanken" style={{ flex: 1 }} /><button type="submit" className="tz-kn hoved">Søk</button></form>
    {svar.rader.length === 0 ? <p className="tz-tom">{svar.tom}</p> : <div className="tz-notater">{svar.rader.map((r, i) => <details key={i}><summary><b>{String(r.tittel)}</b><small>{[r.type, r.dato ? naar(String(r.dato)) : ""].filter(Boolean).join(" · ")}</small></summary><Markdown text={String(r._tekst ?? "")} />{r._h && <a href={r._h} target="_blank" rel="noopener noreferrer">Åpne kilden</a>}</details>)}</div>}</>;
}
function SporPanel() { const l = useLager(); return <div className="tz-spor"><AskBox start={l.spor} /></div>; }
function Kurset({ svar }: Del) {
  const e = svar.ekstra as { ferdig: number; av: number; neste: { href: string; navn: string } | null } | undefined;
  return <>{e && <div className="tz-om"><div className="tz-kurshode"><b className="stor">{e.ferdig} av {e.av}</b><span>kapitler bestått</span></div><div className="tz-fremdrift" role="progressbar" aria-valuenow={e.ferdig} aria-valuemin={0} aria-valuemax={e.av} aria-label="Kapitler bestått"><i style={{ width: `${(e.ferdig / Math.max(1, e.av)) * 100}%` }} /></div>{e.neste && <Link className="tz-kn hoved" href={e.neste.href}>Fortsett: {e.neste.navn}</Link>} <Link className="tz-kn" href="/spill">Åpne aksjespillet</Link></div>}<Tabell svar={svar} /></>;
}
function Hjelp() {
  const l = useLager(), [q, setQ] = useState(""), t = q.trim().toLowerCase();
  const pass = KOMMANDOER.filter((k) => !t || [k.kode, k.navn, k.om, ...k.alias].some((x) => x.toLowerCase().includes(t)));
  return (
    <div className="tz-hjelp">
      <div className="tz-skjema"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Finn en kommando" aria-label="Finn en kommando" style={{ flex: 1 }} /></div>
      {!t && <p className="tz-hurtig"><kbd>/</kbd> kommandolinjen <kbd>↑</kbd><kbd>↓</kbd> velg forslag <kbd>Tab</kbd> fyll ut <kbd>Enter</kbd> kjør <kbd>Esc</kbd> lukk. Skriv selskapet først: <button type="button" className="tz-lenke" onClick={() => l.kjor("EQNR GP")}>EQNR GP</button>. Norske ord virker også, for eksempel <button type="button" className="tz-lenke" onClick={() => l.kjor("rente")}>rente</button>.</p>}
      <div className="tz-hjelpgrid">{GRUPPER.map((g) => { const k = pass.filter((x) => x.gruppe === g); return k.length ? <section key={g}><h3>{g}</h3>{k.map((x) => <button type="button" key={x.kode} onClick={() => l.kjor(x.eks ?? x.kode)} title={erPanel(x) ? "Åpne panelet" : "Åpne siden"}><b>{x.kode}</b><span>{x.navn}<small>{x.om}{x.eks ? `. Eksempel: ${x.eks}` : ""}</small></span></button>)}</section> : null; })}</div>
      {pass.length === 0 && <p className="tz-tom">Ingen kommandoer passer.</p>}
    </div>
  );
}

export default function Innhold(d: Del) {
  const { p, svar, endre, full } = d, e = svar.ekstra as Record<string, unknown> | undefined, tom = <p className="tz-tom">{svar.tom ?? "Ingen tall ennå."}</p>;
  switch (p.k) {
    case "GP": return e?.bars ? <Kursgraf g={e as unknown as GrafData} v={p.v ?? { snitt20: true, rsi: true }} sett={(v) => endre({ v })} full={full} /> : tom;
    case "IMAP": return <Varmekart {...d} />;
    case "FXC": return <><Omregner nok={(e?.nok as Record<string, number | null>) ?? {}} />{svar.rader.length ? <Tabell svar={svar} full={full} /> : tom}</>;
    case "EQS": return <><Sok {...d} />{svar.rader.length ? <Tabell svar={svar} full={full} /> : tom}</>;
    case "COMP": return <><Sammenlign {...d} />{svar.rader.length ? <Tabell svar={svar} full={full} /> : tom}</>;
    case "ALRT": return <Varsler {...d} />;
    case "DES": return <Om {...d} />;
    case "FA": return svar.rader.length ? <Tabell svar={svar} full={full} tips={e?.tips as Record<string, { formel: string; les: string }>} /> : tom;
    case "YCRV": return svar.rader.length ? <Kurver {...d} /> : tom;
    case "ECST": return svar.rader.length ? <Land {...d} /> : tom;
    case "SI": return <Short {...d} />;
    case "WIRP": return svar.rader.length ? <Odds {...d} /> : tom;
    case "PORT": return <Portefolje {...d} />;
    case "KUNN": return <Kunnskap {...d} />;
    case "KI": return <SporPanel />;
    case "KURSET": return <Kurset {...d} />;
    case "HJELP": return <Hjelp />;
    case "BRIEF": return e?.tekst ? <div className="tz-brief"><ReadAloud text={String(e.tekst)} /><Markdown text={String(e.tekst)} /></div> : tom;
    default: return <>{typeof e?.ingress === "string" && e.ingress && <p className="tz-ingress">{e.ingress}</p>}{svar.rader.length ? <Tabell svar={svar} full={full} /> : tom}</>;
  }
}
