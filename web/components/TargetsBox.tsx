"use client";

import { useState } from "react";
import type { ManualTarget } from "@/lib/follow";

const nb = (v: number) => v.toLocaleString("nb-NO", { maximumFractionDigits: 2 });

// Kursmål du har funnet selv, f.eks. fra en meglerrapport eller en nyhetssak
export default function TargetsBox({ symbol, initial, canEdit }: { symbol: string; initial: ManualTarget[]; canEdit: boolean }) {
  const [list, setList] = useState<ManualTarget[]>(initial);
  const [f, setF] = useState({ price: "", who: "", date: new Date().toISOString().slice(0, 10), note: "" });
  const [err, setErr] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const r = await fetch("/api/targets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, ...f }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(d.error ?? "Kunne ikke lagre");
    setList(d);
    setF((x) => ({ ...x, price: "", who: "", note: "" }));
  }
  async function remove(i: number) {
    const r = await fetch(`/api/targets?symbol=${encodeURIComponent(symbol)}&i=${i}`, { method: "DELETE" });
    if (r.ok) setList(await r.json());
  }
  const input = { padding: "6px 10px", borderRadius: 8, border: "1px solid var(--line)", background: "rgba(255,255,255,.04)", color: "var(--text)" } as const;

  return (
    <div>
      {list.length > 0 && (
        <table className="tbl" style={{ marginBottom: 8 }}>
          <thead><tr><th>Fra</th><th>Kursmål</th><th>Dato</th><th><span className="sr">Slett</span></th></tr></thead>
          <tbody>
            {list.map((t, i) => (
              <tr key={i}>
                <td>{t.who}{t.note ? <div className="src">{t.note}</div> : null}</td>
                <td className="m">{nb(t.price)}</td>
                <td className="m">{t.date}</td>
                <td>{canEdit && <button type="button" className="btn" onClick={() => remove(i)} aria-label={`Slett kursmål fra ${t.who}`}>Slett</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {canEdit ? (
        <form onSubmit={add} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "flex-end" }}>
          <label className="src" style={{ display: "grid", gap: 3 }}>Kursmål<input inputMode="decimal" required value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} style={{ ...input, width: 90 }} /></label>
          <label className="src" style={{ display: "grid", gap: 3 }}>Fra hvem<input value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} placeholder="f.eks. DNB Markets" style={{ ...input, width: 150 }} /></label>
          <label className="src" style={{ display: "grid", gap: 3 }}>Dato<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} style={input} /></label>
          <label className="src" style={{ display: "grid", gap: 3, flex: "1 1 140px" }}>Notat<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={200} style={input} /></label>
          <button type="submit" className="btn">Legg til</button>
        </form>
      ) : <p className="note">Legg aksjen i watchlisten for å legge inn kursmål selv.</p>}
      {err && <p className="note" style={{ color: "var(--down)" }}>{err}</p>}
    </div>
  );
}
