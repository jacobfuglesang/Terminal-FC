"use client";
import { useState } from "react";
import type { TmApen, TmFasit } from "@/lib/spill/tidsmaskin";
import { feiltekst, send } from "./api";
import Graf from "./Graf";
import Kap from "./Kap";
import { dato, endring, FARGE, nf } from "./vis";

const celle = (v: string | number | null) => (v === null ? "–" : typeof v === "string" ? v : nf(v, Number.isInteger(v) ? 0 : 1));

export default function TmSkjema({ s, start }: { s: TmApen; start: TmFasit | null }) {
  const [f, setF] = useState(start), [regn, setRegn] = useState(""), [grunn, setGrunn] = useState(""), [p, setP] = useState<number | null>(null), [valg, setValg] = useState(""), [feil, setFeil] = useState(""), [o, setO] = useState(false);
  const enhet = s.indeksert ? "" : s.valuta === "NOK" ? "kr" : s.valuta, r = Number(regn.replace(/\s/g, "").replace("−", "-").replace(",", ".")), rOk = regn.trim() !== "" && Number.isFinite(r);
  // Uker før beslutningen, uten årstall: datoen avsløres først i fasiten
  const uker = s.for.map((_, i) => new Date(Date.UTC(2000, 0, 7 + i * 7)).toISOString().slice(0, 10));
  const fraaar = Math.round(s.for.length / 52);
  return (
    <>
      <section className="g-boks"><p>{s.situasjon}</p>
        <div className="g-kpi">{!s.indeksert && <div><span>Kursen</span><b className="m">{nf(s.kurs, 2)} {enhet}</b></div>}{s.fx && <div><span>Dollarkursen</span><b className="m">{nf(s.fx, 2)} kr</b></div>}<div><span>Bransje</span><b>{s.bransje}</b></div></div>
        <div className="g-rull"><table className="g-tab"><thead><tr><th>Tall fra selskapets rapport</th>{s.perioder.map((x) => <th key={x} className="t-h">{x}</th>)}</tr></thead><tbody>{s.tall.map((rad) => <tr key={String(rad[0])}><td>{rad[0]}</td>{rad.slice(1).map((v, i) => <td key={i} className="t-h m">{celle(v)}</td>)}</tr>)}</tbody></table></div>
        <ul className="g-fakta">{s.fakta.map((x) => <li key={x}>{x}</li>)}</ul></section>
      <section className="g-boks"><h2>Kursen de siste {fraaar} årene</h2><Mini v={s.for} enhet={enhet} n={uker.length} />{s.indeksert && <p className="g-hjelp">Vist som indeks, der 100 er dagen du bestemmer deg.</p>}</section>
      {f ? <Fasit s={s} f={f} /> : (
        <form className="g-boks" onSubmit={async (e) => { e.preventDefault(); setO(true); setFeil(""); try { const x = await send<{ fasit: TmFasit }>({ type: "tidsmaskin", id: s.id, regn: r, grunn, p, valg }); setF(x.fasit); setTimeout(() => document.getElementById("fasit")?.scrollIntoView({ behavior: "smooth" }), 50); } catch (x) { setFeil(feiltekst(x)); } setO(false); }}>
          <h2>Svar før du ser fasiten</h2>
          <label className="g-blokk" htmlFor="regn">1. {s.regn.sporsmal}<span className="g-tall bred"><input id="regn" inputMode="decimal" value={regn} onChange={(e) => setRegn(e.target.value)} /></span></label>
          <fieldset className="g-valg stabel"><legend>2. {s.grunn.sporsmal}</legend>{s.grunn.valg.map((x) => <label key={x} className={grunn === x ? "on" : ""}><input type="radio" name="grunn" checked={grunn === x} onChange={() => setGrunn(x)} />{x}</label>)}</fieldset>
          <fieldset className="g-valg"><legend>3. Hva ville du gjort?</legend>{["kjøpe", "stå over"].map((x) => <label key={x} className={valg === x ? "on" : ""}><input type="radio" name="valg" checked={valg === x} onChange={() => setValg(x)} />{x === "kjøpe" ? "Kjøpe" : "Stå over"}</label>)}</fieldset>
          <label className="g-skyv" htmlFor="tp">4. Hvor sannsynlig er det at aksjen slår OSEBX de neste 12 månedene?<input id="tp" type="range" min={1} max={99} value={p ?? 50} onChange={(e) => setP(Number(e.target.value))} /><b className="m">{p === null ? "–" : `${p} %`}</b></label>
          {feil && <p className="g-feil" role="alert">{feil}</p>}
          <button className="g-knapp stor" disabled={o || !rOk || !grunn || !valg || p === null}>{o ? "Retter …" : "Vis fasit"}</button>
          <p className="g-hjelp">Du kan bare svare én gang. Kjenner du igjen selskapet, så svar ut fra tallene likevel. Hva visste du egentlig da?</p>
        </form>
      )}
    </>
  );
}

function Mini({ v, enhet, n }: { v: number[]; enhet: string; n: number }) {
  if (v.length < 2) return <p className="g-tom">Ingen kursgraf for denne situasjonen.</p>;
  const lo = Math.min(...v), hi = Math.max(...v), y = (x: number) => 96 - ((x - lo) / (hi - lo || 1)) * 92;
  return <><div className="g-flate" style={{ height: 160 }} role="img" aria-label={`Kursen gikk fra ${nf(v[0], 0)} til ${nf(v.at(-1), 0)} ${enhet}. Lavest ${nf(lo, 0)}, høyest ${nf(hi, 0)}.`}><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="100" y1="96" y2="96" className="rute" vectorEffect="non-scaling-stroke" /><polyline points={v.map((x, i) => `${(i / (v.length - 1)) * 100},${y(x)}`).join(" ")} fill="none" stroke={FARGE.meg} strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg></div><p className="g-hjelp">Fra {nf(v[0], 0)} til {nf(v.at(-1), 0)} {enhet} på {n} uker. Lavest {nf(lo, 0)}, høyest {nf(hi, 0)}.</p></>;
}

function Fasit({ s, f }: { s: TmApen; f: TmFasit }) {
  const R = f.resultat;
  return (
    <section id="fasit" className="g-boks g-resultat"><h2>Det var {f.navn}, {dato(f.dato, true)}. Du fikk {nf(f.poeng, f.poeng % 1 ? 1 : 0)} av 10 poeng</h2>
      <ul className="g-liste">
        <li><span className="g-rad"><b>Regnestykket: {f.regn.ok ? "riktig" : `riktig svar er ${nf(f.regn.riktig, f.regn.desimaler)}`}</b><span>{f.regn.forklaring}</span></span><em>{nf(f.regn.poeng, f.regn.poeng % 1 ? 1 : 0)}/3</em></li>
        <li><span className="g-rad"><b>{f.grunn.riktig}</b><span>{f.grunn.hvorfor}</span></span><em>{f.grunn.ok ? 3 : 0}/3</em></li>
        <li><span className="g-rad"><b>Du sa {f.svar.p} % og ville {f.svar.valg === "kjøpe" ? "kjøpt" : "stått over"}</b><span>Aksjen {f.slo ? "slo" : "tapte mot"} {f.indeksnavn} på 12 måneder: {endring(R.aksje12)} mot {endring(R.indeks12)}.</span></span><em>{nf(f.pPoeng, 1)}/4</em></li>
      </ul>
      {f.etter.length > 2 && <Graf navn={`${f.navn} mot ${f.indeksnavn} etterpå`} hoyde={220} perioder={["Alt"]} serier={[{ id: "a", navn: f.navn, farge: FARGE.meg, d: f.etter.map((x) => x[0]), v: f.etter.map((x) => x[1]) }, ...(f.indeks.length > 2 ? [{ id: "ix", navn: f.indeksnavn, farge: FARGE.indeks, d: f.indeks.map((x) => x[0]), v: f.indeks.map((x) => x[1]) }] : [])]} />}
      <div className="g-rull"><table className="g-tab"><thead><tr><th>Etterpå, med utbytte</th><th className="t-h">3 måneder</th><th className="t-h">12 måneder</th><th className="t-h">3 år</th></tr></thead><tbody><tr><td>{f.navn}</td>{["aksje3", "aksje12", "aksje36"].map((k) => <td key={k} className="t-h m">{endring(R[k])}</td>)}</tr><tr><td>{f.indeksnavn}</td>{["indeks3", "indeks12", "indeks36"].map((k) => <td key={k} className="t-h m">{endring(R[k])}</td>)}</tr></tbody></table></div>
      <h3>Hva skjedde?</h3><p>{f.fasit}</p><h3>Signalene som fantes i tallene</h3><ul>{f.signaler.map((x) => <li key={x}>{x}</li>)}</ul><h3>Lærdom</h3><p>{f.laerdom}</p>
      <p>{s.kap.map((k) => <Kap key={k} id={k} />)}</p>
      <p className="g-hjelp">Ett utfall beviser ingenting. En aksje kan stige selv om analysen din var riktig og sa nei. Kilder: {f.kilder.map(([n, u], i) => <span key={u}>{i ? ", " : ""}<a href={u} target="_blank" rel="noopener noreferrer">{n}</a></span>)}. Kurser fra Yahoo Finance{f.indeksnavn !== "OSEBX" ? `. OSEBX-serien går ikke så langt tilbake, så her brukes ${f.indeksnavn}` : ""}.</p>
    </section>
  );
}
