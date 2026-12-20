"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { COMPANIES, COMPANY_ICON, MARKET, MINE, type MenuItem, SHIPPING, SOCIETY, TOOLS } from "@/lib/menu";
import { SEGMENTS } from "@/lib/universe";

type Change = Record<string, number | null>;
export type MineItem = { symbol: string; name: string; owned: boolean };

function Icon({ d }: { d: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const fmtCh = (ch: number | null | undefined) => (ch === null || ch === undefined ? "" : `${ch >= 0 ? "+" : "−"}${Math.abs(ch).toFixed(1).replace(".", ",")}`);

function Group({ title, items, path }: { title: string; items: MenuItem[]; path: string }) {
  return (
    <div className="navgroup">
      <div className="navtitle">{title}</div>
      {items.map((m) => (
        <Link key={m.href} href={m.href} className={`navlink${path === m.href ? " on" : ""}`} aria-current={path === m.href ? "page" : undefined}>
          <Icon d={m.icon} />
          {m.label}
        </Link>
      ))}
    </div>
  );
}

function StockLink({ href, name, ch, path, owned }: { href: string; name: string; ch: number | null | undefined; path: string; owned?: boolean }) {
  return (
    <Link href={href} className={`navlink${path === href ? " on" : ""}`} aria-current={path === href ? "page" : undefined} style={{ minHeight: 30, paddingTop: 4, paddingBottom: 4 }}>
      <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", flex: "none", background: owned ? "var(--accent)" : "transparent", border: "1px solid var(--muted)" }} />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
      <span className={`badge m ${ch === null || ch === undefined ? "" : ch >= 0 ? "upc" : "downc"}`}>{fmtCh(ch)}</span>
      {owned && <span className="sr">(eier)</span>}
    </Link>
  );
}

export default function Sidebar({ changes, mine = [], packs = { shipping: false } }: { changes: Change; mine?: MineItem[]; packs?: Record<string, boolean> }) {
  const path = usePathname();

  async function lock() {
    window.dispatchEvent(new Event("tfc-before-lock")); // la notater lagre det siste før utlogging
    await new Promise((r) => setTimeout(r, 600));
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <aside className="side">
      <Link href="/kommando" className="brand" title="Til kommandosenteret" aria-label="Terminal FC – til kommandosenteret" style={{ color: "inherit" }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#E8EEF5" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 17l5-6 4 3 8-9M15 5h5v5M3 21h18" />
        </svg>
        Terminal FC
      </Link>
      <nav aria-label="Hovedmeny" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Group title="Min terminal" items={MINE} path={path} />
        <div className="navgroup">
          <div className="navtitle">Mine aksjer</div>
          {mine.length === 0 ? (
            <Link href="/watchlist" className="navlink" style={{ minHeight: 30 }}><Icon d="M12 5v14M5 12h14" />Legg til aksjer</Link>
          ) : mine.slice(0, 30).map((m) => (
            <StockLink key={m.symbol} href={`/aksje/${encodeURIComponent(m.symbol)}`} name={m.name} ch={changes[m.symbol]} path={path} owned={m.owned} />
          ))}
        </div>
        <Group title="Marked" items={MARKET} path={path} />
        <Group title="Samfunnssituasjon" items={SOCIETY.filter((m) => !m.pack || packs[m.pack])} path={path} />
        {packs.shipping && (
          <div className="navgroup">
            <div className="navtitle">Sektorpakke · Shipping</div>
            {SHIPPING.map((m) => (
              <Link key={m.href} href={m.href} className={`navlink${path === m.href ? " on" : ""}`} aria-current={path === m.href ? "page" : undefined}>
                <Icon d={m.icon} />
                {m.label}
              </Link>
            ))}
            <details open={path.startsWith("/selskap/")}>
              <summary className="navlink" style={{ cursor: "pointer", listStyle: "none" }}><Icon d={COMPANY_ICON} />Rederiene ({COMPANIES.length})</summary>
              {SEGMENTS.map((seg) => {
                const list = COMPANIES.filter((c) => c.segment === seg);
                if (!list.length) return null;
                return (
                  <div key={seg}>
                    <div style={{ fontSize: 10, color: "var(--dim)", padding: "6px 12px 2px", letterSpacing: ".04em" }}>{seg}</div>
                    {list.map((c) => <StockLink key={c.id} href={`/selskap/${c.id}`} name={c.name} ch={changes[c.symbol]} path={path} />)}
                  </div>
                );
              })}
            </details>
          </div>
        )}
        <Group title="Verktøy" items={TOOLS} path={path} />
      </nav>
      <div className="sidefoot">
        <span>Kurser 15 min forsinket</span>
        <button type="button" className="btn" onClick={lock} style={{ alignSelf: "flex-start" }}>
          Lås
        </button>
      </div>
    </aside>
  );
}
