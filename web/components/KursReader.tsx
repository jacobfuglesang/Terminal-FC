"use client";

import { useEffect } from "react";

// Lagrer automatisk hvor langt du har lest i et kapittel (og hvor du er), så du kan fortsette på en annen enhet.
export default function KursReader({ id, resume }: { id: string; resume: number }) {
  useEffect(() => {
    const max = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (resume > 0.02) {
      const t = setTimeout(() => window.scrollTo({ top: resume * max(), behavior: "auto" }), 150);
      return () => clearTimeout(t);
    }
  }, [resume]);

  useEffect(() => {
    let best = 0;
    let sent = { pct: -1, scroll: -1 };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const state = () => {
      const pos = Math.min(1, window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight));
      best = Math.max(best, Math.round(pos * 100));
      return { pct: best, scroll: Math.round(pos * 1000) / 1000 };
    };
    const save = (keepalive = false) => {
      const s = state();
      if (s.pct === sent.pct && Math.abs(s.scroll - sent.scroll) < 0.01) return;
      sent = s;
      fetch("/api/kurs", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive,
        body: JSON.stringify({ type: "read", id, readPct: s.pct, scroll: s.scroll }) }).catch(() => {});
    };
    const onScroll = () => {
      state();
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => save(), 1500);
    };
    const onHide = () => { if (document.visibilityState === "hidden") save(true); };
    save(); // kapitlet er åpnet
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", () => save(true));
    return () => {
      if (timer) clearTimeout(timer);
      save(true);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [id]);

  return null;
}
