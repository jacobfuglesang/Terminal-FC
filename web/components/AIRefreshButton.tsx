"use client";

import { useState } from "react";

export default function AIRefreshButton() {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    const r = await fetch("/api/ai-refresh", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(d.error ?? "Kunne ikke bestille");
    const t = new Date(d.at).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Oslo" });
    setMsg(`${d.note ? `${d.note} (${t}).` : `Bestilt ${t}.`} Kjøres ved neste henting: innen 15 min i børstiden, ellers innen en time. Mange aksjer tas over et par kjøringer.`);
  }
  return (
    <span style={{ display: "inline-flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="btn" onClick={go} disabled={busy}>Oppdater KI nå</button>
      {msg && <span className="src" role="status">{msg}</span>}
    </span>
  );
}
