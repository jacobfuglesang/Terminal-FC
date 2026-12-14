"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function FollowButton({ symbol, name }: { symbol: string; name: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  async function add() {
    const r = await fetch("/api/watchlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, name }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(d.error ?? "Kunne ikke legge til");
    router.refresh();
  }
  return (
    <span>
      <button type="button" className="pillbtn solid" onClick={add}>Legg i watchlist</button>
      {msg && <span className="src" style={{ marginLeft: 8 }}>{msg}</span>}
    </span>
  );
}
