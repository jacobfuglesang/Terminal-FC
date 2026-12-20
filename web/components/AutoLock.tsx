"use client";

import { useEffect } from "react";

// Logger ut automatisk etter en periode uten aktivitet, og når du kommer tilbake til en fane som har vært skjult lenge.
export default function AutoLock({ idleMinutes }: { idleMinutes: number }) {
  useEffect(() => {
    const limit = idleMinutes * 60_000;
    let last = Date.now();
    let hiddenAt: number | null = null;
    let done = false;
    const lock = async () => {
      if (done) return;
      done = true;
      window.dispatchEvent(new Event("tfc-before-lock")); // f.eks. notater lagrer det siste
      await new Promise((r) => setTimeout(r, 800));
      try {
        await fetch("/api/logout", { method: "POST" });
      } finally {
        window.location.href = `/login?neste=${encodeURIComponent(window.location.pathname)}`;
      }
    };
    const touch = () => { last = Date.now(); };
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"];
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const onVis = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > limit) lock();
      else { hiddenAt = null; touch(); }
    };
    document.addEventListener("visibilitychange", onVis);
    const t = window.setInterval(() => { if (Date.now() - last > limit) lock(); }, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      document.removeEventListener("visibilitychange", onVis);
      window.clearInterval(t);
    };
  }, [idleMinutes]);
  // Låses terminalen (automatisk eller med knappen), låses storskjermen også (se Kommando.tsx)
  useEffect(() => {
    const f = () => {
      try {
        const ch = new BroadcastChannel("tfc-skjerm");
        ch.postMessage({ t: "lock" });
        ch.close();
      } catch { /* eldre nettleser */ }
    };
    window.addEventListener("tfc-before-lock", f);
    return () => window.removeEventListener("tfc-before-lock", f);
  }, []);
  return null;
}
