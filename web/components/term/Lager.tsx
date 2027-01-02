"use client";

// Felles tilstand for det nye utseendet: skjermene, kommandoene og lagringen. Ligger i rammen, så den lever videre når du bytter side.
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { finnKmd } from "@/lib/term/kommandoer";
import { type Treff, tolk } from "@/lib/term/parse";
import { MAKS_PANELER, MAKS_SKJERMER, standard } from "@/lib/term/skjermer";
import type { Instrument, Oppsett, PanelT, SkjermT, Svar } from "@/lib/term/typer";
import { csv, filnavn } from "@/lib/term/vis";

type Lager = {
  skjermer: SkjermT[]; aktiv: string; inst: Instrument[]; melding: string; blink: { id: string; n: number } | null; spor: { tekst: string; n: number } | null; lagret: "ok" | "lagrer" | "feil";
  bytt: (id: string) => void; kjor: (tekst: string | Treff) => boolean; sett: (skjerm: string, f: (p: PanelT[]) => PanelT[]) => void; endre: (skjerm: string, panel: string, x: Partial<PanelT>) => void;
  settSym: (s: string) => void; nySkjerm: (navn: string) => void; slettSkjerm: (id: string) => void; nullstill: (id: string) => void; meld: (t: string) => void; husk: (id: string, s: Svar) => void; navn: (s?: string) => string;
};
const C = createContext<Lager | null>(null);
export const useLager = () => { const l = useContext(C); if (!l) throw new Error("Lager mangler"); return l; };

const nyId = () => Math.random().toString(36).slice(2, 8);
export function lastNed(s: Svar) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv(s)], { type: "text/csv;charset=utf-8" }));
  a.download = filnavn(s);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export default function LagerGiver({ start, tid, shipping, children }: { start: Oppsett; tid: string | null; shipping: boolean; children: React.ReactNode }) {
  const router = useRouter(), sti = usePathname();
  const [skjermer, setSkjermer] = useState<SkjermT[]>(start.skjermer);
  const [aktiv, setAktiv] = useState(start.skjermer[0].id);
  const [inst, setInst] = useState<Instrument[]>([]);
  const [melding, setMelding] = useState("");
  const [blink, setBlink] = useState<Lager["blink"]>(null);
  const [spor, setSpor] = useState<Lager["spor"]>(null);
  const [lagret, setLagret] = useState<Lager["lagret"]>("ok");
  const na = useRef({ skjermer, aktiv, sti, inst }); na.current = { skjermer, aktiv, sti, inst };
  const sistTid = useRef(tid), urort = useRef(true), timer = useRef<number | null>(null), svar = useRef(new Map<string, Svar>()), sistPanel = useRef<string | null>(null), sistSym = useRef<string | null>(null);

  const meld = useCallback((t: string) => setMelding(t), []);
  // Skjermen i adressen gjelder ved innlasting, så en lenke eller et bokmerke åpner riktig skjerm
  useEffect(() => { const s = new URLSearchParams(window.location.search).get("s"); if (s && na.current.skjermer.some((x) => x.id === s)) setAktiv(s); }, [sti]);
  useEffect(() => { fetch("/api/term").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.inst) setInst(j.inst); }).catch(() => {}); }, []);

  // ---------- Lagring ----------
  const lagre = useCallback(async (beacon = false) => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    if (urort.current) return;
    urort.current = true;
    const body = JSON.stringify({ oppsett: { v: 1, skjermer: na.current.skjermer } });
    try {
      const r = await fetch("/api/term", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: beacon });
      if (r.status === 401) { window.location.href = "/login"; return; }
      if (!r.ok) throw new Error();
      sistTid.current = (await r.json()).tid;
      if (urort.current) setLagret("ok");
    } catch { urort.current = false; setLagret("feil"); }
  }, []);
  const endret = useCallback(() => { urort.current = false; setLagret("lagrer"); if (timer.current) window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void lagre(), 900); }, [lagre]);
  useEffect(() => {
    const ut = () => void lagre(true);
    const vis = async () => {
      if (document.visibilityState === "hidden") { ut(); return; }
      // Kommer du tilbake hit etter å ha brukt en annen enhet, hentes oppsettet derfra
      if (!urort.current) return;
      try { const j = await (await fetch("/api/term?bare=oppsett")).json(); if (j.tid && j.tid !== sistTid.current && urort.current) { sistTid.current = j.tid; setSkjermer(j.oppsett.skjermer); } } catch { /* prøver igjen neste gang */ }
    };
    window.addEventListener("tfc-before-lock", ut); window.addEventListener("pagehide", ut); document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener("tfc-before-lock", ut); window.removeEventListener("pagehide", ut); document.removeEventListener("visibilitychange", vis); };
  }, [lagre]);

  // ---------- Skjermer og paneler ----------
  const bytt = useCallback((id: string) => {
    setAktiv(id);
    const url = id === na.current.skjermer[0].id ? "/" : `/?s=${encodeURIComponent(id)}`;
    if (na.current.sti === "/") { window.history.replaceState(null, "", url); window.scrollTo({ top: 0 }); } else router.push(url);
  }, [router]);
  const sett = useCallback((id: string, f: (p: PanelT[]) => PanelT[]) => { setSkjermer((x) => x.map((s) => (s.id === id ? { ...s, paneler: f(s.paneler) } : s))); endret(); }, [endret]);
  const endre = useCallback((id: string, pid: string, x: Partial<PanelT>) => sett(id, (p) => p.map((q) => (q.id === pid ? { ...q, ...x } : q))), [sett]);
  const navn = useCallback((s?: string) => (s ? na.current.inst.find((i) => i.s === s)?.navn ?? s.replace(/\.OL$/, "") : ""), []);
  const settSym = useCallback((s: string) => { sistSym.current = s; setSkjermer((x) => x.map((k) => (k.id === "selskap" ? { ...k, sym: s } : k))); endret(); }, [endret]);

  const kjor = useCallback((inn: string | Treff): boolean => {
    const { skjermer: sk, inst: ii, aktiv: ak } = na.current;
    const t = typeof inn === "string" ? tolk(inn, { inst: ii, skjermer: sk }) : inn;
    if (t.t === "feil") { setMelding(t.tekst); return false; }
    if (t.t === "side") { setMelding(`Åpner ${t.navn}.`); router.push(t.href); return true; }
    if (t.t === "skjerm") { setMelding(`Skjermen ${t.navn}.`); bytt(t.id); return true; }
    if (t.t === "csv") {
      const skjerm = sk.find((s) => s.id === ak), id = skjerm?.paneler.some((p) => p.id === sistPanel.current?.split(":")[1]) ? sistPanel.current! : `${ak}:${skjerm?.paneler[0]?.id}`, d = svar.current.get(id);
      if (!d?.rader.length) { setMelding("Trykk på et panel med en tabell først, og skriv CSV igjen."); return false; }
      lastNed(d); setMelding(`Lastet ned ${d.tittel}.`); return true;
    }
    const indeks = (s: string) => { const i = ii.find((x) => x.s === s); return i ? i.type !== "aksje" : /[\^=]/.test(s); };
    if (t.t === "selskap") {
      if (indeks(t.s)) return kjor({ t: "panel", k: "GP", s: t.s });
      settSym(t.s); setMelding(`Viser ${navn(t.s)}.`); bytt("selskap"); return true;
    }
    const k = finnKmd(t.k);
    if (!k) return false;
    // Fra en vanlig side åpnes panelet på skjermen det hører hjemme på
    let mal = ak;
    if (na.current.sti !== "/") mal = t.s && !indeks(t.s) && k.gruppe === "Selskap" ? "selskap" : ak;
    const skjerm = sk.find((s) => s.id === mal) ?? sk[0];
    mal = skjerm.id;
    let s = t.s;
    if (!s && k.sym === "må") s = mal === "selskap" ? "*" : sistSym.current ?? (["GP", "HP"].includes(k.kode) ? "OSEBX.OL" : "EQNR.OL");
    if (s && s !== "*" && !indeks(s)) { sistSym.current = s; if (mal === "selskap") { settSym(s); s = "*"; } }
    if (k.kode === "KI" && t.a) setSpor({ tekst: t.a, n: Date.now() });
    const a = k.kode === "KI" ? undefined : t.a;
    const har = skjerm.paneler.find((p) => p.k === k.kode && (p.s ?? "") === (s ?? ""));
    if (!har && skjerm.paneler.length >= MAKS_PANELER) { setMelding(`Skjermen har plass til ${MAKS_PANELER} paneler. Lukk et først.`); return false; }
    const id = har?.id ?? nyId();
    if (har) { if (a !== undefined) endre(mal, id, { a }); } else sett(mal, (p) => [{ id, k: k.kode, b: k.b ?? 6, ...(s ? { s } : {}), ...(a ? { a } : {}) }, ...p]);
    setBlink({ id, n: Date.now() });
    sistPanel.current = `${mal}:${id}`;
    setMelding(`${har ? "Viser" : "Åpnet"} ${k.navn.toLowerCase().replace(/^ki/, "KI").replace("spør ki", "Spør KI")}${s && s !== "*" ? ` for ${navn(s)}` : s === "*" && t.s ? ` for ${navn(t.s)}` : ""}.`);
    if (na.current.sti !== "/" || mal !== ak) bytt(mal);
    return true;
  }, [bytt, endre, navn, router, sett, settSym]);

  const nySkjerm = useCallback((n: string) => {
    const { skjermer: sk, aktiv: ak } = na.current, fra = sk.find((s) => s.id === ak)!;
    if (sk.length >= MAKS_SKJERMER) { setMelding("Du kan ikke ha flere skjermer. Slett en av dine egne først."); return; }
    const id = `egen-${nyId()}`;
    // Paneler som fulgte et valgt selskap, låses til det selskapet på den nye skjermen
    setSkjermer([...sk, { id, navn: n.trim().slice(0, 30), egen: true, paneler: fra.paneler.map((p) => ({ ...p, ...(p.s === "*" ? { s: fra.sym ?? "EQNR.OL" } : {}) })) }]);
    endret(); setMelding(`Lagret skjermen ${n.trim()}.`); setTimeout(() => bytt(id), 0);
  }, [bytt, endret]);
  const slettSkjerm = useCallback((id: string) => { setSkjermer((x) => x.filter((s) => s.id !== id || !s.egen)); endret(); bytt(na.current.skjermer[0].id); setMelding("Skjermen er slettet."); }, [bytt, endret]);
  const nullstill = useCallback((id: string) => { const s = standard(shipping).find((x) => x.id === id); if (!s) return; setSkjermer((x) => x.map((y) => (y.id === id ? { ...s, sym: y.sym ?? s.sym } : y))); endret(); setMelding(`${s.navn} er satt tilbake slik den var.`); }, [endret, shipping]);
  const husk = useCallback((id: string, s: Svar) => { svar.current.set(id, s); }, []);

  // «/?k=EQNR GP» kjører en kommando, for eksempel fra et varsel på mobilen
  const ventK = useRef<string | null>(null);
  useEffect(() => { const k = new URLSearchParams(window.location.search).get("k"); if (k && sti === "/") { ventK.current = k; window.history.replaceState(null, "", "/"); } if (ventK.current && inst.length) { const x = ventK.current; ventK.current = null; kjor(x); } }, [inst, sti, kjor]);
  // Det panelet du sist trykket i, er det CSV gjelder
  useEffect(() => { const f = (e: PointerEvent | FocusEvent) => { const p = (e.target as HTMLElement | null)?.closest?.("[data-panel]"); if (p) sistPanel.current = p.getAttribute("data-panel"); }; document.addEventListener("pointerdown", f); document.addEventListener("focusin", f); return () => { document.removeEventListener("pointerdown", f); document.removeEventListener("focusin", f); }; }, []);

  const v = useMemo<Lager>(() => ({ skjermer, aktiv, inst, melding, blink, spor, lagret, bytt, kjor, sett, endre, settSym, nySkjerm, slettSkjerm, nullstill, meld, husk, navn }), [skjermer, aktiv, inst, melding, blink, spor, lagret, bytt, kjor, sett, endre, settSym, nySkjerm, slettSkjerm, nullstill, meld, husk, navn]);
  return <C.Provider value={v}>{children}</C.Provider>;
}
