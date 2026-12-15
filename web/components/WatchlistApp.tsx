"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import AIRefreshButton from "@/components/AIRefreshButton";

export type WRow = {
  symbol: string; name: string; owned: boolean; sector: string | null; currency: string;
  price: number | null; d1: number | null; m1: number | null; next: string | null; nextKind: string | null;
  target: number | null; aiAt: string | null; aiTier: string | null; kort: string | null;
};
type Hit = { symbol: string; name: string; exchange: string; type: string };

const nb = (v: number | null, d = 2) => (v === null || Number.isNaN(v) ? "–" : v.toLocaleString("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pc = (v: number | null) => (v === null ? "–" : `${v >= 0 ? "+" : "−"}${nb(Math.abs(v), 1)} %`);
const col = (v: number | null) => (v === null ? undefined : v >= 0 ? "var(--up)" : "var(--down)");
const VALID = /^[A-Z0-9][A-Z0-9.\-^=]{0,19}$/;
const ago = (iso: string | null) => {
  if (!iso) return "venter";
  const m = (Date.now() - new Date(iso).getTime()) / 60000;
  return m < 60 ? `${Math.max(1, Math.round(m))} min siden` : m < 1440 ? `${Math.round(m / 60)} t siden` : `${Math.round(m / 1440)} d siden`;
};

export default function WatchlistApp({ rows }: { rows: WRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [del, setDel] = useState<string | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) return void setHits([]);
    const t = setTimeout(async () => {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`);
      const d = await r.json().catch(() => []);
      if (r.status === 401) return void (window.location.href = "/login?neste=/watchlist");
      if (!r.ok) return setMsg(d.error ?? "Søket feilet");
      setMsg("");
      setHits(Array.isArray(d) ? d : []);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  async function add(h: { symbol: string; name?: string; exchange?: string }) {
    setBusy(h.symbol);
    const r = await fetch("/api/watchlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(h) });
    const d = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) return setMsg(d.error ?? "Kunne ikke legge til");
    setMsg(`${h.symbol} er lagt til. Kurser kommer ved neste henting, og KI-siden i løpet av en kjøring eller to.`);
    setQ("");
    setHits([]);
    router.refresh();
  }

  async function remove(symbol: string) {
    const r = await fetch(`/api/watchlist?symbol=${encodeURIComponent(symbol)}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    setDel(null);
    if (!r.ok) return setMsg(d.error ?? "Kunne ikke fjerne");
    router.refresh();
  }

  const typed = q.trim().toUpperCase();
  const have = new Set(rows.map((r) => r.symbol));

  return (
    <>
      <section className="panel" aria-labelledby="h-add">
        <div className="ph"><h2 id="h-add">Legg til aksje</h2><span className="src">Alle børser Yahoo Finance dekker · Oslo-aksjer slutter på .OL</span></div>
        <label htmlFor="wl-q" className="sr">Søk etter aksje</label>
        <input id="wl-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk på navn eller ticker, f.eks. Equinor, NHY.OL eller Apple" autoComplete="off"
          style={{ width: "100%", maxWidth: 560, padding: "10px 14px", borderRadius: 999, border: "1px solid var(--line)", background: "rgba(255,255,255,.04)", color: "var(--text)", fontSize: 14 }} />
        {(hits.length > 0 || (VALID.test(typed) && typed.length >= 2)) && (
          <div className="card" style={{ marginTop: 8, maxWidth: 560, padding: 6 }}>
            {hits.map((h) => (
              <div key={h.symbol} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px" }}>
                <b className="m" style={{ minWidth: 90 }}>{h.symbol}</b>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{h.name}</span>
                <span className="src">{h.exchange}</span>
                {have.has(h.symbol) ? <span className="src">På listen</span> : <button type="button" className="btn" disabled={busy === h.symbol} onClick={() => add(h)}>Legg til</button>}
              </div>
            ))}
            {VALID.test(typed) && !hits.some((h) => h.symbol === typed) && !have.has(typed) && (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 8px", borderTop: hits.length ? "1px solid var(--line2)" : undefined }}>
                <span className="src" style={{ flex: 1 }}>Finner du den ikke? Legg til tickeren slik du skrev den.</span>
                <button type="button" className="btn" onClick={() => add({ symbol: typed })}>Legg til {typed}</button>
              </div>
            )}
          </div>
        )}
        {msg && <p className="note" role="status">{msg}</p>}
      </section>

      <section className="panel" aria-labelledby="h-wl">
        <div className="ph"><h2 id="h-wl">Dine aksjer</h2><span className="src">{rows.filter((r) => r.owned).length} eier · {rows.filter((r) => !r.owned).length} følger</span></div>
        {rows.length > 0 && <div style={{ marginBottom: 10 }}><AIRefreshButton /></div>}
        {rows.length === 0 ? <div className="empty">Ingen aksjer ennå. Søk over for å legge til den første.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table className="tbl" style={{ minWidth: 860 }}>
              <thead>
                <tr><th>Aksje</th><th>Kurs</th><th>I dag</th><th>1 mnd</th><th title="Analytikernes snittkursmål fra Yahoo, sett mot kursen nå">Kursmål</th><th>Neste hendelse</th><th>KI-side</th><th><span className="sr">Fjern</span></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.symbol}>
                    <td style={{ maxWidth: 320 }}>
                      <Link href={`/aksje/${encodeURIComponent(r.symbol)}`} style={{ color: "var(--text)", fontWeight: 600 }}>{r.name}</Link>{" "}
                      <span className={`chip2 ${r.owned ? "q" : ""}`}>{r.owned ? "Eier" : "Følger"}</span>
                      <div className="src">{r.symbol}{r.sector ? ` · ${r.sector}` : ""}</div>
                      {r.kort && <div className="src" style={{ marginTop: 3, whiteSpace: "normal", lineHeight: 1.4 }}>{r.kort.length > 150 ? `${r.kort.slice(0, 150)} …` : r.kort}</div>}
                    </td>
                    <td className="m">{r.price === null ? <span className="chip2 w" title="Yahoo Finance har ingen kurser for denne tickeren. Kommer det ikke kurser innen neste henting, er tickeren trolig feil.">Ingen kurs – sjekk tickeren</span> : <>{nb(r.price)} <span className="src">{r.currency.replace("GBp", "pence")}</span></>}</td>
                    <td className="m" style={{ color: col(r.d1) }}>{pc(r.d1)}</td>
                    <td className="m" style={{ color: col(r.m1) }}>{pc(r.m1)}</td>
                    <td className="m">{r.target ? <>{nb(r.target)}<div className="src">{r.price ? pc((r.target / r.price - 1) * 100) : ""} fra kurs</div></> : "–"}</td>
                    <td>{r.next ? <><span className="m">{new Date(`${r.next}T12:00:00Z`).toLocaleDateString("nb-NO", { day: "numeric", month: "short" })}</span><div className="src">{r.nextKind}</div></> : <span className="src">–</span>}</td>
                    <td><span className="src">{ago(r.aiAt)}</span><div className="src">{r.aiTier === "eier" ? "Dyp" : r.aiTier ? "Enkel" : ""}</div></td>
                    <td>
                      {r.owned ? null : del === r.symbol ? (
                        <span style={{ display: "inline-flex", gap: 4 }}>
                          <button type="button" className="btn" onClick={() => setDel(null)}>Avbryt</button>
                          <button type="button" className="btn" style={{ color: "var(--down)", borderColor: "var(--down)" }} onClick={() => remove(r.symbol)}>Fjern</button>
                        </span>
                      ) : <button type="button" className="btn" onClick={() => setDel(r.symbol)} aria-label={`Fjern ${r.name}`}>Fjern</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note">Aksjer du eier oppdateres med dyp KI-analyse fire ganger om dagen (06:30, 12:00, 16:45, 22:00) og ekstra ved viktige nyheter. Aksjer du følger får en enklere analyse to ganger om dagen (06:30 og 16:45). Kursmål er analytikernes meninger, ikke terminalens.</p>
      </section>
    </>
  );
}
