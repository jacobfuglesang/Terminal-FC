"use client";

import { useEffect, useRef, useState } from "react";

export type Pick = { symbol: string; name: string; exchange?: string; currency?: string };

const VALID = /^[A-Z0-9][A-Z0-9.\-^=]{0,19}$/;

// Søkefelt for aksjer: viser først aksjene du har i terminalen, deretter treff fra Yahoo Finance (alle børser)
export default function StockPicker({ value, known, onPick, id = "stockpick" }: { value: Pick | null; known: Pick[]; onPick: (p: Pick) => void; id?: string }) {
  const [q, setQ] = useState(value ? `${value.name} (${value.symbol})` : "");
  const [open, setOpen] = useState(false);
  const [remote, setRemote] = useState<Pick[]>([]);
  const [hi, setHi] = useState(0);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const term = q.trim().toLowerCase();

  useEffect(() => {
    if (!open || term.length < 2 || value && q === `${value.name} (${value.symbol})`) return void setRemote([]);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`);
        const d = await r.json().catch(() => []);
        if (!r.ok) return setErr(d.error ?? "Søket svarte ikke");
        setErr("");
        setRemote(Array.isArray(d) ? d : []);
      } catch {
        setErr("Søket svarte ikke. Skriv tickeren, f.eks. EQNR.OL.");
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const local = (term ? known.filter((k) => k.name.toLowerCase().includes(term) || k.symbol.toLowerCase().includes(term)) : known).slice(0, 12);
  const seen = new Set(local.map((l) => l.symbol));
  const typed = q.trim().toUpperCase();
  const list: (Pick & { tag: string })[] = [
    ...local.map((l) => ({ ...l, tag: "I terminalen" })),
    ...remote.filter((r) => !seen.has(r.symbol)).map((r) => ({ ...r, tag: r.exchange || "Yahoo" })),
  ];
  if (VALID.test(typed) && typed.length >= 2 && !list.some((l) => l.symbol === typed)) list.push({ symbol: typed, name: typed, tag: "Bruk tickeren slik den er skrevet" });

  function choose(p: Pick) {
    onPick(p);
    setQ(`${p.name} (${p.symbol})`);
    setOpen(false);
  }

  return (
    <div ref={box} style={{ position: "relative", minWidth: 260 }}>
      <input id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" autoComplete="off"
        value={q} placeholder="Søk på navn eller ticker" required
        onFocus={(e) => { setOpen(true); e.currentTarget.select(); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter" && open && list[hi]) { e.preventDefault(); choose(list[hi]); }
          else if (e.key === "Escape") setOpen(false);
        }}
        style={{ width: "100%", background: "var(--inset)", color: "var(--text)", border: "1px solid var(--line)", borderRadius: 6, padding: "7px 10px" }} />
      {open && list.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="card" style={{ position: "absolute", zIndex: 20, top: "calc(100% + 4px)", left: 0, right: 0, minWidth: 320, maxHeight: 320, overflowY: "auto", margin: 0, padding: 4, listStyle: "none", background: "#111316" }}>
          {list.map((p, i) => (
            <li key={`${p.symbol}-${i}`} role="option" aria-selected={i === hi} onMouseDown={(e) => { e.preventDefault(); choose(p); }} onMouseEnter={() => setHi(i)}
              style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "7px 8px", borderRadius: 8, cursor: "pointer", background: i === hi ? "rgba(255,255,255,.07)" : undefined }}>
              <b className="m" style={{ minWidth: 86, fontSize: 12 }}>{p.symbol}</b>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</span>
              <span className="src" style={{ whiteSpace: "nowrap" }}>{p.tag}</span>
            </li>
          ))}
        </ul>
      )}
      {err && open && <div className="src" style={{ marginTop: 4 }}>{err}</div>}
    </div>
  );
}
