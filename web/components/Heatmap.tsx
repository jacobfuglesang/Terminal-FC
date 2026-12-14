import Link from "next/link";
import { pct } from "@/lib/format";

const short = (v: number | null) => (v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);
import { treemap } from "@/lib/treemap";

export type HeatItem = { id: string; ticker: string; name: string; size: number; change: number | null; href?: string };

// Grønn skala for opp, rød for ned. Terskler i prosent, så kartet kan leses uten å se tallene.
function color(ch: number | null, scale: number) {
  if (ch === null) return "#1C1F24";
  const s = ch / scale;
  if (s >= 1) return "#0F7A4F";
  if (s >= 0.33) return "#145C3E";
  if (s > 0.03) return "#1A3F31";
  if (s > -0.03) return "#25282D";
  if (s > -0.33) return "#4A1F22";
  if (s > -1) return "#7A2226";
  return "#A3242A";
}

export default function Heatmap({ items, scale = 3, height = 300, label }: { items: HeatItem[]; scale?: number; height?: number; label: string }) {
  const cells = treemap(items);
  if (cells.length === 0) return <div className="empty">Ingen kurser å vise ennå.</div>;
  return (
    <div className="heat" style={{ height }} role="list" aria-label={label}>
      {cells.map((c) => {
        const area = c.w * c.h;
        const big = area > 260, tiny = area < 70;
        return (
          <Link
            key={c.id}
            role="listitem"
            href={c.href ?? `/selskap/${c.id}`}
            className="cell"
            title={`${c.name}: ${c.change === null ? "ingen endring registrert" : pct(c.change)}`}
            style={{ left: `${c.x}%`, top: `${c.y}%`, width: `${c.w}%`, height: `${c.h}%`, background: color(c.change, scale) }}
          >
            <span className="m" style={{ fontSize: big ? 14 : tiny ? 10 : 12, fontWeight: 600 }}>{c.ticker}</span>
            {!tiny || c.h > 12 ? <span className="m" style={{ fontSize: big ? 12 : 10 }}>{short(c.change)}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}
