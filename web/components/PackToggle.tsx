"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function PackToggle({ id, on, label }: { id: string; on: boolean; label: string }) {
  const router = useRouter();
  const [val, setVal] = useState(on);
  const [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true);
    const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packs: { [id]: !val } }) });
    setBusy(false);
    if (r.ok) {
      setVal(!val);
      router.refresh();
    }
  }
  return (
    <button type="button" role="switch" aria-checked={val} aria-label={label} disabled={busy} onClick={flip} className="switch" data-on={val}>
      <span />
    </button>
  );
}
