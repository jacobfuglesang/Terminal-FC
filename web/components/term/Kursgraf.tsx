"use client";

// Kursgrafen (GP): lys eller linje, volum, snitt, Bollinger, RSI og MACD. Tegnes i piksler, så teksten er like stor i alle paneler.
import { useMemo, useRef, useState } from "react";
import { type Bar, bollinger, type Linje, macd, rsi, sma } from "@/lib/term/indikatorer";
import type { PanelT } from "@/lib/term/typer";
import { medFortegn, tall } from "@/lib/term/vis";
import { akse } from "./Linjer";
import { useBredde, useMobil } from "./Tabell";

export type GrafData = { bars: Bar[]; fra: number; intradag: boolean; uke: boolean; pris: number | null; endring: number | null; periode: number | null; valuta: string; d: number; symbol: string };
const KNAPPER: [string, string, string][] = [["linje", "Linje", "Vis en linje i stedet for lys"], ["snitt20", "Snitt 20", "Snittet av de siste 20 kursene"], ["snitt50", "Snitt 50", "Snittet av de siste 50 kursene"], ["boll", "Bollinger", "Hvor mye kursen vanligvis svinger rundt snittet"], ["rsi", "RSI", "Hvor raskt kursen har steget eller falt de siste 14 kursene, fra 0 til 100"], ["macd", "MACD", "Forskjellen mellom et raskt og et tregt snitt"]];
const OPP = "#3ddc97", NED = "#ff7b7b", ACC = "#f5a623";

export default function Kursgraf({ g, v, sett, full }: { g: GrafData; v: NonNullable<PanelT["v"]>; sett: (v: NonNullable<PanelT["v"]>) => void; full?: boolean }) {
  const [ref, B] = useBredde<HTMLDivElement>(), mobil = useMobil(), svg = useRef<SVGSVGElement>(null), [i, setI] = useState<number | null>(null);
  const { bars, fra } = g;
  const ind = useMemo(() => { const c = bars.map((b) => b[4]); return { s20: sma(c, 20), s50: sma(c, 50), bo: bollinger(c), rsi: rsi(c), macd: macd(c) }; }, [bars]);
  const n = bars.length - fra, V = 6, H = Math.max(54, tall(bars[bars.length - 1][4], bars[bars.length - 1][4] >= 10000 ? 0 : g.d).length * 7 + 12), w = Math.max(80, B - V - H), steg = w / Math.max(n, 1), X = (j: number) => V + (j - fra + 0.5) * steg;
  const hk = full ? Math.max(260, Math.min(560, (typeof window === "undefined" ? 800 : window.innerHeight) - 420)) : mobil ? 220 : 270, hv = 46, hi = 74, T = 10;
  const harVol = !!g.valuta && bars.slice(fra).some((b) => (b[5] ?? 0) > 0), yv = T + hk + 8, yr = yv + (harVol ? hv + 14 : 0), ym = yr + (v.rsi ? hi + 16 : 0), bunn = ym + (v.macd ? hi + 16 : 0), hoyde = bunn + 20;
  const synlig = (l: Linje) => l.slice(fra).filter((x): x is number => x !== null);
  const ak = useMemo(() => {
    const s = bars.slice(fra), a = [...s.map((b) => (v.linje ? b[4] : b[3])), ...s.map((b) => (v.linje ? b[4] : b[2])), ...(v.boll ? [...synlig(ind.bo.ovre), ...synlig(ind.bo.nedre)] : []), ...(v.snitt20 ? synlig(ind.s20) : []), ...(v.snitt50 ? synlig(ind.s50) : [])];
    const lo = Math.min(...a), hi2 = Math.max(...a), p = (hi2 - lo) * 0.04 || hi2 * 0.01 || 1, t = akse(lo, hi2, 5);
    return { lo: lo - p, hi: hi2 + p, t: t.t.filter((x) => x >= lo - p && x <= hi2 + p), d: t.d };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, fra, v.linje, v.boll, v.snitt20, v.snitt50, ind]);
  const Y = (x: number) => T + (1 - (x - ak.lo) / (ak.hi - ak.lo)) * hk;
  const sti = (l: Linje, f: (x: number) => number) => { let p = ""; for (let j = fra; j < bars.length; j++) { const x = l[j]; if (x !== null) p += `${p ? "L" : "M"}${X(j).toFixed(1)} ${f(x).toFixed(1)}`; } return p; };
  const maksV = Math.max(1, ...bars.slice(fra).map((b) => b[5] ?? 0)), br = Math.max(1, Math.min(14, steg * 0.66));
  const YR = (x: number) => yr + 4 + (1 - x / 100) * hi;
  const mm = Math.max(1e-9, ...[...synlig(ind.macd.macd), ...synlig(ind.macd.signal), ...synlig(ind.macd.hist)].map(Math.abs)), YM = (x: number) => ym + 4 + hi / 2 - (x / mm) * (hi / 2 - 2);
  const naar = (t: number) => { const d = new Date(t * 1000); return g.intradag ? d.toLocaleString("nb-NO", { timeZone: "Europe/Oslo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : `${g.uke ? "uken fra " : ""}${d.toLocaleDateString("nb-NO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`; };
  const merker = useMemo(() => {
    const ut: [number, string][] = []; let f = "";
    const spenn = bars.length > fra ? bars[bars.length - 1][0] - bars[fra][0] : 0;
    for (let j = fra; j < bars.length; j++) {
      const d = new Date(bars[j][0] * 1000), o = { timeZone: g.intradag ? "Europe/Oslo" : "UTC" } as const;
      const k = g.intradag ? (spenn < 86400 ? d.toLocaleTimeString("nb-NO", { ...o, hour: "2-digit" }).slice(0, 2) : d.toLocaleDateString("nb-NO", { ...o, weekday: "short" })) : g.uke ? String(d.getUTCFullYear()) : spenn < 40 * 86400 ? `${d.getUTCDate()}.` : d.toLocaleDateString("nb-NO", { ...o, month: "short" });
      if (k !== f) { if (j > fra) ut.push([j, k]); f = k; }
    }
    const min = g.intradag && spenn < 86400 ? 34 : 40, vis: [number, string][] = [];
    for (const m of ut) if (X(m[0]) < V + w - 16 && (!vis.length || X(m[0]) - X(vis[vis.length - 1][0]) >= min)) vis.push(m);
    return vis;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, fra, w, g.intradag, g.uke]);
  const finn = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); setI(Math.max(fra, Math.min(bars.length - 1, fra + Math.floor((e.clientX - r.left - V) / steg)))); };
  const b = i === null ? null : bars[i], foer = i !== null && i > 0 ? bars[i - 1][4] : null;
  const kropp = useMemo(() => { const p = { ov: "", nv: "", ok: "", nk: "", vo: "", vn: "" }; for (let j = fra; j < bars.length; j++) { const [, o, h, l, c, vol] = bars[j], x = X(j), opp = c >= o, a = Y(Math.max(o, c)), hh = Math.max(1, Math.abs(Y(o) - Y(c))); const vk = `M${x.toFixed(1)} ${Y(h).toFixed(1)}V${Y(l).toFixed(1)}`, kk = `M${(x - br / 2).toFixed(1)} ${a.toFixed(1)}h${br.toFixed(1)}v${hh.toFixed(1)}h${(-br).toFixed(1)}z`; if (opp) { p.ov += vk; p.ok += kk; } else { p.nv += vk; p.nk += kk; } if (vol) { const q = (vol / maksV) * hv, vv = `M${(x - br / 2).toFixed(1)} ${(yv + hv - q).toFixed(1)}h${br.toFixed(1)}v${q.toFixed(1)}h${(-br).toFixed(1)}z`; if (opp) p.vo += vv; else p.vn += vv; } } return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bars, fra, B, ak, hk]);
  const siste = bars[bars.length - 1][4];
  return (
    <div className="tz-kurs">
      <div className="tz-kurshode">
        <b>{g.pris === null ? "–" : tall(g.pris, g.d)}</b><span>{g.valuta}</span>
        {g.endring !== null && <span className={g.endring >= 0 ? "opp" : "ned"}>{medFortegn(g.endring, 2)} siste dag</span>}
        {g.periode !== null && <span className={g.periode >= 0 ? "opp" : "ned"}>{medFortegn(g.periode, 1)} i perioden</span>}
      </div>
      <div className="tz-valg" role="group" aria-label="Hva grafen viser">{KNAPPER.map(([k, t, h]) => <button type="button" key={k} title={h} aria-pressed={!!v[k]} onClick={() => sett({ ...v, [k]: !v[k] })}>{t}</button>)}</div>
      <div className="tz-les" aria-hidden="true">{b ? <>{naar(b[0])} · Å {tall(b[1], g.d)} · H {tall(b[2], g.d)} · L {tall(b[3], g.d)} · S {tall(b[4], g.d)}{foer ? <> · <span className={b[4] >= foer ? "opp" : "ned"}>{medFortegn((b[4] / foer - 1) * 100, 2)}</span></> : null}{b[5] ? ` · ${tall(b[5], 0)} omsatt` : ""}{v.rsi && ind.rsi[i!] !== null ? ` · RSI ${tall(ind.rsi[i!]!, 0)}` : ""}</> : "Pek på grafen for å lese av kursene."}</div>
      <div ref={ref}>
        {B > 0 && (
          <svg ref={svg} width={B} height={hoyde} role="img" aria-label={`Kursgraf. ${g.pris === null ? "" : `Siste kurs ${tall(g.pris, g.d)}.`} Kursene står også som tabell med kommandoen HP.`} onPointerMove={finn} onPointerDown={finn} onPointerLeave={() => setI(null)} style={{ touchAction: "pan-y", display: "block" }}>
            {ak.t.map((t) => <g key={t}><path d={`M${V} ${Y(t)}H${V + w}`} stroke="#1c2127" /><text x={V + w + 6} y={Y(t) + 4} className="tz-akse">{tall(t, ak.d)}</text></g>)}
            {merker.map(([j, t]) => <g key={j}><path d={`M${X(j)} ${T}V${bunn}`} stroke="#14181c" /><text x={X(j)} y={hoyde - 5} className="tz-akse" textAnchor="middle">{t}</text></g>)}
            {v.boll && (() => { const o = sti(ind.bo.ovre, Y), u = sti(ind.bo.nedre, Y); return <><path d={o} fill="none" stroke="#9085e9" strokeWidth="1.2" /><path d={u} fill="none" stroke="#9085e9" strokeWidth="1.2" /></>; })()}
            {v.linje ? <path d={sti(bars.map((x) => x[4]), Y)} fill="none" stroke="#e6e9ed" strokeWidth="1.8" /> : <><path d={kropp.ov} stroke={OPP} fill="none" /><path d={kropp.nv} stroke={NED} fill="none" /><path d={kropp.ok} fill={OPP} /><path d={kropp.nk} fill={NED} /></>}
            {v.snitt20 && <path d={sti(ind.s20, Y)} fill="none" stroke={ACC} strokeWidth="1.6" />}
            {v.snitt50 && <path d={sti(ind.s50, Y)} fill="none" stroke="#7cc0ff" strokeWidth="1.6" />}
            <path d={`M${V} ${Y(siste)}H${V + w}`} stroke="#6b747e" strokeDasharray="2 4" />
            <rect x={V + w + 2} y={Y(siste) - 8} width={H - 4} height="16" rx="2" fill={ACC} /><text x={V + w + 6} y={Y(siste) + 4} className="tz-akse" style={{ fill: "#120c00", fontWeight: 700 }}>{tall(siste, siste >= 10000 ? 0 : g.d)}</text>
            {harVol && <><path d={kropp.vo} fill="#1f5b43" /><path d={kropp.vn} fill="#6a2f35" /><text x={V + w + 6} y={yv + 10} className="tz-akse">Volum</text></>}
            {v.rsi && <><path d={`M${V} ${YR(70)}H${V + w}M${V} ${YR(30)}H${V + w}`} stroke="#353c45" strokeDasharray="3 4" /><path d={sti(ind.rsi, YR)} fill="none" stroke={ACC} strokeWidth="1.5" /><text x={V + w + 6} y={YR(70) + 4} className="tz-akse">70</text><text x={V + w + 6} y={YR(30) + 4} className="tz-akse">30</text><text x={V + 2} y={yr + 10} className="tz-akse">RSI 14</text></>}
            {v.macd && <><path d={`M${V} ${YM(0)}H${V + w}`} stroke="#353c45" />{bars.slice(fra).map((_, j) => { const x = ind.macd.hist[fra + j]; return x === null ? null : <rect key={j} x={X(fra + j) - br / 2} width={br} y={Math.min(YM(x), YM(0))} height={Math.max(0.5, Math.abs(YM(x) - YM(0)))} fill="#4a525c" />; })}<path d={sti(ind.macd.macd, YM)} fill="none" stroke={ACC} strokeWidth="1.5" /><path d={sti(ind.macd.signal, YM)} fill="none" stroke="#7cc0ff" strokeWidth="1.5" /><text x={V + 2} y={ym + 10} className="tz-akse">MACD 12, 26, 9</text></>}
            {i !== null && b && <><path d={`M${X(i)} ${T}V${bunn}`} stroke="#8b949e" strokeDasharray="3 3" /><path d={`M${V} ${Y(b[4])}H${V + w}`} stroke="#8b949e" strokeDasharray="3 3" /></>}
          </svg>
        )}
      </div>
      {(v.snitt20 || v.snitt50 || v.boll || v.macd) && <ul className="tz-tegn">{v.snitt20 && <li><i style={{ background: ACC }} />Snitt 20</li>}{v.snitt50 && <li><i style={{ background: "#7cc0ff" }} />Snitt 50</li>}{v.boll && <li><i style={{ background: "#9085e9" }} />Bollinger</li>}{v.macd && <li><i style={{ background: "#7cc0ff" }} />MACD-signal</li>}</ul>}
    </div>
  );
}
