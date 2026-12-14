import { fmt, pct } from "@/lib/format";

export type Tile = { label: string; price: number | null; change: number | null; decimals?: number; suffix?: string; href?: string };

// Blå fliser når kursen er opp i dag, røde når den er ned, grå når den står stille eller mangler
export default function QuoteTiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles">
      {tiles.map((t) => {
        const cls = t.change === null || t.change === undefined || Math.abs(t.change) < 0.005 ? "flat" : t.change > 0 ? "upt" : "downt";
        const body = (
          <>
            <div className="tl"><span>{t.label}</span><span className="m">{t.change === null ? "–" : pct(t.change)}</span></div>
            <div className="tv m">{t.price === null ? "–" : fmt(t.price, t.decimals ?? 2)}{t.suffix ?? ""}</div>
          </>
        );
        return t.href ? (
          <a key={t.label} href={t.href} className={`tile ${cls}`}>{body}</a>
        ) : (
          <div key={t.label} className={`tile ${cls}`}>{body}</div>
        );
      })}
    </div>
  );
}
