"use client";

import { useId, useMemo, useRef, useState } from "react";

// Linjegraf for spillet. Én akse alltid. Flere serier vises som endring i prosent fra samme startpunkt.
export type GrafSerie = { id: string; navn: string; farge: string; d: string[]; v: number[] };
export type Periode = "1D" | "5D" | "1M" | "6M" | "1Å" | "3Å" | "5Å" | "10Å" | "Alt";
const DAGER: Record<Periode, number> = { "1D": 1, "5D": 7, "1M": 31, "6M": 183, "1Å": 366, "3Å": 1096, "5Å": 1827, "10Å": 3653, Alt: 1e6 };
const NAVN: Record<Periode, string> = { "1D": "1 dag", "5D": "5 dager", "1M": "1 mnd", "6M": "6 mnd", "1Å": "1 år", "3Å": "3 år", "5Å": "5 år", "10Å": "10 år", Alt: "Alt" };
const oslo = (o: Intl.DateTimeFormatOptions, t: string) => new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", ...o }).format(new Date(t.length === 10 ? `${t}T12:00:00Z` : t));
const tall = (v: number, d: number) => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

function pene(lo: number, hi: number, n = 4): number[] {
  const r = (hi - lo) / n || 1, p = 10 ** Math.floor(Math.log10(r)), m = r / p;
  const s = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p, out: number[] = [];
  for (let x = Math.ceil(lo / s) * s; x <= hi + 1e-9; x += s) out.push(Math.abs(x) < 1e-9 ? 0 : x);
  return out;
}

export default function Graf({ serier, intradag, perioder = [], start, hoyde = 260, enhet = "pct", navn, bytt }: {
  serier: GrafSerie[]; intradag?: GrafSerie[]; perioder?: Periode[]; start?: Periode; hoyde?: number; enhet?: "pct" | "kr"; navn: string; bytt?: { kr: string; pct: string };
}) {
  const [p, setP] = useState<Periode>(start ?? perioder[0] ?? "Alt");
  const [e, setE] = useState<"pct" | "kr">(enhet);
  const [hov, setHov] = useState<number | null>(null);
  const boks = useRef<HTMLDivElement>(null);
  const id = useId();
  const dag = p === "1D" || p === "5D";

  const data = useMemo(() => {
    const src = (dag && intradag ? intradag : serier).filter((s) => s.d.length > 1);
    const bruk = e === "kr" ? src.slice(0, 1) : src;
    if (!bruk.length) return null;
    const hoved = bruk[0], slutt = Date.parse(hoved.d.at(-1)!);
    const osl = (t: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date(t));
    let i0 = 0;
    if (p === "1D") { const siste = osl(hoved.d.at(-1)!); i0 = hoved.d.findIndex((t) => osl(t) === siste); } else if (p !== "Alt") { const fra = slutt - DAGER[p] * 864e5; i0 = Math.max(0, hoved.d.findIndex((t) => Date.parse(t) >= fra)); }
    const d = hoved.d.slice(i0);
    if (d.length < 2) return null;
    // De andre seriene legges på samme datoer som hovedserien
    const ut = bruk.map((s, k) => {
      let v: (number | null)[];
      if (k === 0) v = s.v.slice(i0);
      else { let j = 0; v = d.map((t) => { while (j + 1 < s.d.length && s.d[j + 1] <= t) j++; return s.d[j] <= t ? s.v[j] : null; }); }
      const b = v.find((x) => x !== null) ?? 1;
      return { ...s, raw: v, y: e === "pct" ? v.map((x) => (x === null ? null : (x / b - 1) * 100)) : v };
    });
    const alle = ut.flatMap((s) => s.y.filter((x): x is number => x !== null));
    let lo = Math.min(...alle, ...(e === "pct" ? [0] : [])), hi = Math.max(...alle, ...(e === "pct" ? [0] : []));
    const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.02 || 1;
    lo -= pad; hi += pad;
    const t0 = Date.parse(d[0]), t1 = Date.parse(d.at(-1)!);
    const x = d.map((t, i) => (dag ? i / (d.length - 1) : (Date.parse(t) - t0) / (t1 - t0 || 1)) * 100);
    return { d, x, ut, lo, hi, ticks: pene(lo, hi) };
  }, [serier, intradag, p, e, dag]);

  const velger = (perioder.length > 1 || bytt) && (
    <div className="g-grafvalg">
      {perioder.length > 1 && <div className="g-pills" role="group" aria-label="Periode">{perioder.map((x) => <button key={x} type="button" className={x === p ? "on" : ""} aria-pressed={x === p} onClick={() => { setP(x); setHov(null); }}>{NAVN[x]}</button>)}</div>}
      {bytt && <div className="g-pills" role="group" aria-label="Visning">{(["kr", "pct"] as const).map((x) => <button key={x} type="button" className={x === e ? "on" : ""} aria-pressed={x === e} onClick={() => { setE(x); setHov(null); }}>{bytt[x]}</button>)}</div>}
    </div>
  );
  if (!data) return <div>{velger}<div className="g-tom" style={{ minHeight: hoyde }}>Det er for lite kursdata for denne perioden ennå.</div></div>;
  const { d, x, ut, lo, hi, ticks } = data;
  const Y = (v: number) => (1 - (v - lo) / (hi - lo)) * 100;
  const fm = (v: number | null) => (v === null ? "–" : e === "pct" ? `${v > 0 ? "+" : ""}${tall(v, 1).replace("-", "−")} %` : `${tall(v, hi > 1000 ? 0 : 2)} kr`);
  const spenn = (Date.parse(d.at(-1)!) - Date.parse(d[0])) / 864e5, steg = Math.abs((ticks[1] ?? 0) - (ticks[0] ?? 0)), yd = steg >= 1 ? 0 : steg >= 0.1 ? 1 : 2;
  const dt = (t: string, lang = false) => oslo(dag ? { ...(p === "5D" || lang ? { day: "numeric", month: "short" } : {}), hour: "2-digit", minute: "2-digit" } : spenn > 400 && !lang ? { month: "short", year: "numeric" } : { day: "numeric", month: "short", ...(lang ? { year: "numeric" } : {}) }, t);
  const finn = (cx: number) => { const r = boks.current!.getBoundingClientRect(), m = ((cx - r.left) / r.width) * 100; let a = 0, b = x.length - 1; while (a < b) { const c = (a + b) >> 1; if (x[c] < m) a = c + 1; else b = c; } return a > 0 && m - x[a - 1] < x[a] - m ? a - 1 : a; };
  const akse = [...new Set([0, 1, 2, 3].map((k) => { let i = 0; const m = (k / 3) * 100; while (i < x.length - 1 && x[i] < m) i++; return i; }))];
  const rader = Array.from(new Set(Array.from({ length: Math.min(12, d.length) }, (_, i) => Math.round((i / (Math.min(12, d.length) - 1 || 1)) * (d.length - 1)))));
  return (
    <div className="g-graf">
      {velger}
      {ut.length > 1 && <div className="g-forklaring">{ut.map((s) => <span key={s.id}><i style={{ background: s.farge }} />{s.navn} <b className="m">{fm(s.y.at(-1) ?? null)}</b></span>)}</div>}
      <div className="g-plot">
        <div className="g-yakse m" aria-hidden="true" style={{ height: hoyde }}>{ticks.map((t) => <span key={t} style={{ top: `${Y(t)}%` }}>{`${tall(t, yd).replace("-", "−")}${e === "pct" ? " %" : ""}`}</span>)}</div>
        <div ref={boks} className="g-flate" style={{ height: hoyde }} tabIndex={0} role="img" aria-labelledby={id}
          onPointerMove={(ev) => setHov(finn(ev.clientX))} onPointerDown={(ev) => setHov(finn(ev.clientX))} onPointerLeave={() => setHov(null)} onBlur={() => setHov(null)}
          onKeyDown={(ev) => { if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { ev.preventDefault(); setHov((h) => Math.min(d.length - 1, Math.max(0, (h ?? d.length - 1) + (ev.key === "ArrowLeft" ? -1 : 1)))); } }}>
          <span id={id} className="g-skjult">{navn}. {ut.map((s) => `${s.navn}: ${fm(s.y.at(-1) ?? null)}`).join(". ")}. Bruk piltastene for å lese av.</span>
          <svg viewBox={`0 0 100 100`} preserveAspectRatio="none" aria-hidden="true">
            {ticks.map((t) => <line key={t} x1="0" x2="100" y1={Y(t)} y2={Y(t)} className={t === 0 && e === "pct" ? "null" : "rute"} vectorEffect="non-scaling-stroke" />)}
            {hov !== null && <line x1={x[hov]} x2={x[hov]} y1="0" y2="100" className="sikte" vectorEffect="non-scaling-stroke" />}
            {[...ut].reverse().map((s) => <polyline key={s.id} points={s.y.map((v, i) => (v === null ? "" : `${x[i].toFixed(3)},${Y(v).toFixed(3)}`)).join(" ")} fill="none" stroke={s.farge} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
          </svg>
          {hov !== null && ut.map((s) => (s.y[hov] === null ? null : <i key={s.id} className="g-punkt" style={{ left: `${x[hov]}%`, top: `${Y(s.y[hov]!)}%`, background: s.farge }} />))}
          {hov !== null && (
            <div className="g-tips" style={x[hov] > 55 ? { right: `calc(${100 - x[hov]}% + 12px)` } : { left: `calc(${x[hov]}% + 12px)` }}>
              <div className="dato">{dt(d[hov], true)}</div>
              {ut.map((s) => <div key={s.id}><i style={{ background: s.farge }} />{s.navn} <b className="m">{fm(s.y[hov])}</b></div>)}
            </div>
          )}
        </div>
      </div>
      <div className="g-xakse">{akse.map((i, k) => <span key={k}>{dt(d[i])}</span>)}</div>
      <details className="g-tabell"><summary>Vis som tabell</summary>
        <div className="g-rull"><table><thead><tr><th>Dato</th>{ut.map((s) => <th key={s.id} className="t-h">{s.navn}</th>)}</tr></thead><tbody>{rader.map((i) => <tr key={i}><td>{dt(d[i], true)}</td>{ut.map((s) => <td key={s.id} className="t-h m">{fm(s.y[i])}</td>)}</tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
