"use client";

import { useMemo, useState } from "react";
import type { Card, Tile } from "@/lib/fc";

const nb = (d: number) => new Intl.NumberFormat("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d });
const pc = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${v >= 0 ? "+" : "−"}${nb(1).format(Math.abs(v))} %`);
const cls = (v: number | null | undefined) => (v === null || v === undefined ? "" : v >= 0 ? "fc-up" : "fc-down");
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });

export function TileView({ t }: { t: Tile }) {
  return (
    <div className="fc-tile">
      <div className="fc-tile-l">{t.label}</div>
      <div className="fc-tile-v">{t.value}</div>
      <div className={`fc-tile-c ${cls(t.change)}`}>{t.value.includes("%") ? t.note ?? "" : pc(t.change)}</div>
    </div>
  );
}

function Chart({ c }: { c: Extract<Card, { type: "chart" }> }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = 200, P = 8;
  const pts = c.points;
  const geo = useMemo(() => {
    if (pts.length < 2) return null;
    const vs = pts.map((p) => p.v);
    const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
    const xy = pts.map((p, i) => [P + (i / (pts.length - 1)) * (W - 2 * P), P + (1 - (p.v - lo) / span) * (H - 2 * P)] as const);
    const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
    return { xy, line, area: `${line} L${W - P} ${H} L${P} ${H} Z`, lo, hi };
  }, [pts]);
  const d = c.decimals ?? 2;
  if (!geo) return <div className="fc-empty">Ingen kursdata ennå.</div>;
  const h = hover !== null ? pts[hover] : null;
  return (
    <div>
      <div className="fc-chart-head">
        <span className="fc-big">{nb(d).format(h ? h.v : pts[pts.length - 1].v)}</span>
        <span className={cls(c.change)}>{h ? day(h.t) : `${pc(c.change)} i perioden`}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="fc-chart" preserveAspectRatio="none"
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (pts.length - 1));
          setHover(Math.max(0, Math.min(pts.length - 1, i)));
        }}
        onMouseLeave={() => setHover(null)} role="img" aria-label={`${c.title}. Fra ${nb(d).format(pts[0].v)} til ${nb(d).format(pts[pts.length - 1].v)}.`}>
        <defs>
          <linearGradient id={`fa-${c.title.length}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#3fd4ff" stopOpacity=".35" />
            <stop offset="100%" stopColor="#3fd4ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={geo.area} fill={`url(#fa-${c.title.length})`} />
        <path d={geo.line} fill="none" stroke="#5fdcff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {hover !== null && <line x1={geo.xy[hover][0]} x2={geo.xy[hover][0]} y1="0" y2={H} stroke="#9fefff" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="fc-chart-foot"><span>{day(pts[0].t)}</span><span>Høy {nb(d).format(geo.hi)} · Lav {nb(d).format(geo.lo)}</span><span>{day(pts[pts.length - 1].t)}</span></div>
      {c.note && <div className="fc-note">{c.note}</div>}
    </div>
  );
}

const COLORS = ["#5fdcff", "#ffb547", "#63f0ae", "#ff7bd0"];

function Compare({ c }: { c: Extract<Card, { type: "compare" }> }) {
  const [hover, setHover] = useState<string | null>(null);
  const W = 560, H = 210, P = 8;
  const geo = useMemo(() => {
    const all = c.series.flatMap((x) => x.points);
    if (all.length < 2) return null;
    const days = [...new Set(all.map((p) => p.t))].sort();
    const vs = all.map((p) => p.v);
    const lo = Math.min(...vs, 100), hi = Math.max(...vs, 100), span = hi - lo || 1;
    const x = (t: string) => P + (days.indexOf(t) / Math.max(1, days.length - 1)) * (W - 2 * P);
    const y = (v: number) => P + (1 - (v - lo) / span) * (H - 2 * P);
    const lines = c.series.map((sr) => sr.points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" "));
    return { days, lines, base: y(100), x, lo, hi };
  }, [c.series]);
  if (!geo) return <div className="fc-empty">Ingen kursdata ennå.</div>;
  const at = (sr: (typeof c.series)[number]) => (hover ? sr.points.find((p) => p.t === hover) ?? null : sr.points[sr.points.length - 1] ?? null);
  return (
    <div>
      <div className="fc-legend">
        {c.series.map((sr, i) => {
          const p = at(sr);
          const ch = p ? p.v - 100 : null;
          return (
            <span key={sr.label}>
              <i style={{ background: COLORS[i % COLORS.length] }} />{sr.label}{" "}
              <b className={cls(hover ? ch : sr.change)}>{pc(hover ? ch : sr.change)}</b>
            </span>
          );
        })}
        {hover && <span className="fc-meta">{day(hover)}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="fc-chart" preserveAspectRatio="none" role="img" aria-label={`${c.title}. ${c.series.map((sr) => `${sr.label} ${pc(sr.change)}`).join(", ")}.`}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (geo.days.length - 1));
          setHover(geo.days[Math.max(0, Math.min(geo.days.length - 1, i))]);
        }}
        onMouseLeave={() => setHover(null)}>
        <line x1={P} x2={W - P} y1={geo.base} y2={geo.base} stroke="#2a5a70" strokeDasharray="4 4" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {geo.lines.map((d, i) => <path key={i} d={d} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
        {hover && <line x1={geo.x(hover)} x2={geo.x(hover)} y1="0" y2={H} stroke="#9fefff" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="fc-chart-foot"><span>{day(geo.days[0])}</span><span>Stiplet linje = 100 (startpunktet)</span><span>{day(geo.days[geo.days.length - 1])}</span></div>
      {c.note && <div className="fc-note">{c.note}</div>}
    </div>
  );
}

export function CardView({ c }: { c: Card }) {
  return (
    <section className={`fc-card fc-card-${c.type}`} aria-label={c.title}>
      <h3>{c.title}</h3>
      {c.type === "tiles" && <div className="fc-tiles">{c.items.map((t) => <TileView key={t.label} t={t} />)}</div>}
      {c.type === "chart" && <Chart c={c} />}
      {c.type === "compare" && <Compare c={c} />}
      {c.type === "news" && (
        c.items.length ? (
          <ul className="fc-news">
            {c.items.map((n, i) => (
              <li key={i}>
                {n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">{n.title}</a> : <span>{n.title}</span>}
                <div className="fc-meta">{n.source}{n.time ? ` · ${n.time}` : ""}</div>
              </li>
            ))}
          </ul>
        ) : <div className="fc-empty">Ingen nyheter funnet.</div>
      )}
      {c.type === "table" && (
        <>
          <table className="fc-table">
            <thead><tr>{c.columns.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {c.rows.map((r, i) => (
                <tr key={i}>{r.map((v, j) => <td key={j} className={c.pctCols?.includes(j) && typeof v === "number" ? cls(v) : ""}>{c.pctCols?.includes(j) && typeof v === "number" ? pc(v) : v ?? "–"}</td>)}</tr>
              ))}
            </tbody>
          </table>
          {c.note && <div className="fc-note">{c.note}</div>}
        </>
      )}
      {c.type === "events" && (
        c.items.length ? (
          <ul className="fc-events">
            {c.items.map((e, i) => (
              <li key={i} className={e.mine ? "fc-mine" : ""}>
                <span className="fc-date">{day(e.date)}</span>
                <span><b>{e.who}</b> {e.what}{e.mine && <span className="fc-chip">{e.mine}</span>}</span>
              </li>
            ))}
          </ul>
        ) : <div className="fc-empty">Ingen hendelser i perioden.</div>
      )}
    </section>
  );
}
