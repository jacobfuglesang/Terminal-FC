"use client";

// Rammen i det nye utseendet: kommandolinjen, kurslinjen, skjermene og menyen som kan åpnes.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MineItem } from "@/components/Sidebar";
import type { TickerItem } from "@/components/TopBar";
import { findPage, MARKET, type MenuItem, MINE, SHIPPING, SOCIETY, TOOLS } from "@/lib/menu";
import { osloStatus } from "@/lib/term/bors";
import { foresla } from "@/lib/term/parse";
import { useLager } from "./Lager";
import { useMobil } from "./Tabell";

export const Ikon = ({ d, n = 16 }: { d: string; n?: number }) => <svg width={n} height={n} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

function Kommandolinje() {
  const l = useLager(), mobil = useMobil(), ref = useRef<HTMLInputElement>(null), boks = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(""), [apen, setApen] = useState(false), [valgt, setValgt] = useState(-1), hist = useRef<string[]>([]), hi = useRef(-1);
  const forslag = useMemo(() => (apen ? foresla(q, { inst: l.inst, skjermer: l.skjermer }) : []), [apen, q, l.inst, l.skjermer]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const m = e.target as HTMLElement, skriver = m.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(m.tagName);
      // Esc i et felt i et panel slipper feltet, så «/» virker igjen
      if (e.key === "Escape" && skriver && m.closest("[data-panel]")) { m.blur(); return; }
      if ((e.key === "/" && !skriver && !e.metaKey && !e.ctrlKey && !e.altKey) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); ref.current?.focus(); ref.current?.select(); setApen(true); }
    };
    const ute = (e: PointerEvent) => { if (!boks.current?.contains(e.target as Node)) setApen(false); };
    window.addEventListener("keydown", f); document.addEventListener("pointerdown", ute);
    return () => { window.removeEventListener("keydown", f); document.removeEventListener("pointerdown", ute); };
  }, []);
  const kjor = (x: string) => { if (!x.trim()) return; if (l.kjor(x)) { hist.current = [x, ...hist.current.filter((y) => y !== x)].slice(0, 30); hi.current = -1; setQ(""); setApen(false); setValgt(-1); ref.current?.blur(); } };
  return (
    <div className="tz-kmd" ref={boks}>
      <label htmlFor="tz-kmd" aria-hidden="true">&gt;</label>
      <input id="tz-kmd" ref={ref} type="text" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" value={q} placeholder={mobil ? "Kommando eller selskap" : "Kommando eller selskap, for eksempel EQNR GP"} aria-label="Kommandolinje. Trykk skråstrek for å komme hit." role="combobox" aria-expanded={apen && forslag.length > 0} aria-controls="tz-forslag" aria-activedescendant={valgt >= 0 ? `tz-f${valgt}` : undefined}
        onFocus={() => setApen(true)} onChange={(e) => { setQ(e.target.value); setApen(true); setValgt(-1); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); kjor(valgt >= 0 ? forslag[valgt].kjor : q); }
          else if (e.key === "ArrowDown") { e.preventDefault(); setApen(true); setValgt((v) => Math.min(v + 1, forslag.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); if (valgt >= 0) setValgt((v) => v - 1); else if (hist.current.length) { hi.current = Math.min(hi.current + 1, hist.current.length - 1); setQ(hist.current[hi.current]); } }
          else if (e.key === "Tab" && valgt < 0 && q && forslag[0]) { e.preventDefault(); setQ(`${forslag[0].kjor} `); }
          else if (e.key === "Escape") { setApen(false); setValgt(-1); ref.current?.blur(); }
        }} />
      {apen && forslag.length > 0 && (
        <div className="tz-forslag" id="tz-forslag" role="listbox" aria-label="Forslag">
          {forslag.map((f, i) => (
            <button type="button" key={f.kjor} id={`tz-f${i}`} role="option" aria-selected={i === valgt} tabIndex={-1} onPointerMove={() => setValgt(i)} onClick={() => kjor(f.kjor)}>
              <b>{f.kode}</b><span>{f.navn}</span><small>{f.om}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Klokke() {
  const [t, setT] = useState<{ apen: boolean; tekst: string } | null>(null);
  useEffect(() => { const f = () => { const s = osloStatus(); setT({ apen: s.apen, tekst: `Oslo Børs ${s.apen ? "åpen" : "stengt"} · ${new Date().toLocaleString("nb-NO", { timeZone: "Europe/Oslo", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` }); }; f(); const i = setInterval(f, 15_000); return () => clearInterval(i); }, []);
  return <span className="tz-klokke">{t && <i data-apen={t.apen} aria-hidden="true" />}{t?.tekst ?? ""}</span>;
}

function Meny({ lukk, mine, changes, packs }: { lukk: () => void; mine: MineItem[]; changes: Record<string, number | null>; packs: Record<string, boolean> }) {
  const sti = usePathname(), ref = useRef<HTMLDivElement>(null), router = useRouter();
  useEffect(() => {
    const foer = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    const f = (e: KeyboardEvent) => {
      if (e.key === "Escape") lukk();
      if (e.key !== "Tab") return;
      const x = [...(ref.current?.querySelectorAll<HTMLElement>("a,button") ?? [])], a = document.activeElement;
      if (e.shiftKey && a === x[0]) { e.preventDefault(); x.at(-1)?.focus(); } else if (!e.shiftKey && a === x.at(-1)) { e.preventDefault(); x[0]?.focus(); }
    };
    document.addEventListener("keydown", f); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", f); document.body.style.overflow = ""; foer?.focus(); };
  }, [lukk]);
  const laas = async () => { window.dispatchEvent(new Event("tfc-before-lock")); await new Promise((r) => setTimeout(r, 600)); await fetch("/api/logout", { method: "POST" }); window.location.href = "/login"; };
  const gammelt = async () => { await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ utseende: "gammel" }) }); lukk(); router.push("/"); router.refresh(); };
  const G = ({ t, x }: { t: string; x: MenuItem[] }) => <div><h3>{t}</h3>{x.map((m) => <Link key={m.href} href={m.href} onClick={lukk} aria-current={sti === m.href ? "page" : undefined}><Ikon d={m.icon} />{m.label}</Link>)}</div>;
  return (
    <div className="tz-slor" onClick={(e) => { if (e.target === e.currentTarget) lukk(); }}>
      <div className="tz-meny" ref={ref} role="dialog" aria-modal="true" aria-label="Meny">
        <div className="tz-menyhode"><b>Meny</b><button type="button" className="tz-ik" onClick={lukk} aria-label="Lukk menyen"><Ikon d="M6 6l12 12M18 6L6 18" /></button></div>
        <nav aria-label="Alle sider">
          <G t="Min terminal" x={MINE.map((m) => (m.href === "/" ? { ...m, label: "Skjermene" } : m))} />
          {mine.length > 0 && <div><h3>Aksjene dine</h3>{mine.slice(0, 30).map((m) => <Link key={m.symbol} href={`/aksje/${encodeURIComponent(m.symbol)}`} onClick={lukk} aria-current={sti === `/aksje/${encodeURIComponent(m.symbol)}` ? "page" : undefined}><span className="tz-navn">{m.name}</span><span className={`tz-tall ${changes[m.symbol] == null ? "" : changes[m.symbol]! >= 0 ? "opp" : "ned"}`}>{changes[m.symbol] == null ? "" : `${changes[m.symbol]! >= 0 ? "+" : "−"}${Math.abs(changes[m.symbol]!).toFixed(1).replace(".", ",")} %`}</span></Link>)}</div>}
          <G t="Marked" x={MARKET} />
          <G t="Samfunnssituasjon" x={SOCIETY.filter((m) => !m.pack || packs[m.pack])} />
          {packs.shipping && <G t="Shipping" x={SHIPPING} />}
          <G t="Verktøy" x={[...TOOLS, { href: "/kommando", label: "Kommandosenteret", sub: "", icon: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" }, { href: "/oversikt", label: "Gammel forside", sub: "", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" }]} />
        </nav>
        <div className="tz-menybunn"><button type="button" className="tz-kn" onClick={gammelt}>Bytt til gammelt utseende</button><button type="button" className="tz-kn" onClick={laas}>Lås terminalen</button></div>
      </div>
    </div>
  );
}

export default function Ramme({ ticker, mine, changes, packs, children }: { ticker: TickerItem[]; mine: MineItem[]; changes: Record<string, number | null>; packs: Record<string, boolean>; children: React.ReactNode }) {
  const l = useLager(), sti = usePathname(), router = useRouter(), hjem = sti === "/", side = findPage(sti), [meny, setMeny] = useState(false), rad = useRef<HTMLElement>(null);
  useEffect(() => { const i = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 120_000); return () => clearInterval(i); }, [router]);
  // På mobil ligger skjermene i en rad som kan dras. Den valgte skal alltid synes
  useEffect(() => { const r = rad.current, a = r?.querySelector<HTMLElement>('[aria-current="page"]'); if (r && a) r.scrollTo({ left: a.offsetLeft - r.clientWidth / 2 + a.clientWidth / 2 }); }, [l.aktiv, hjem]);
  return (
    <div className="tz">
      <a className="tz-hopp" href="#tz-innhold">Hopp til innholdet</a>
      <header className="tz-topp">
        <button type="button" className="tz-ik tz-menyknapp" onClick={() => setMeny(true)} aria-label="Åpne menyen" aria-haspopup="dialog"><Ikon d="M4 6h16M4 12h16M4 18h16" n={18} /></button>
        <Link href="/" className="tz-merke" onClick={(e) => { if (hjem) { e.preventDefault(); l.bytt(l.skjermer[0].id); } }}>TERMINAL <span>FC</span></Link>
        <Kommandolinje />
        <span role="status" className="tz-melding">{l.melding}</span>
        <Klokke />
      </header>
      <div className="tz-rull tz-linje"><div>{ticker.length === 0 ? <span>Venter på kurser …</span> : ticker.map((t) => <button type="button" key={t.label} onClick={() => l.kjor(`${t.label.replace("/", "")} GP`)}><b>{t.label}</b> {t.price} <span className={t.up === null ? "" : t.up ? "opp" : "ned"}>{t.change}</span></button>)}</div></div>
      <nav className="tz-skjermer tz-rull" aria-label="Skjermer" ref={rad}>
        {l.skjermer.map((s) => <button type="button" key={s.id} aria-current={hjem && s.id === l.aktiv ? "page" : undefined} onClick={() => l.bytt(s.id)}>{s.navn}</button>)}
      </nav>
      <div id="tz-innhold" tabIndex={-1}>
        {hjem ? children : <div className="tz-side"><div className="tz-sidehode"><h1>{side.label}</h1>{side.sub && <p>{side.sub}</p>}</div><main>{children}</main></div>}
      </div>
      {meny && <Meny lukk={() => setMeny(false)} mine={mine} changes={changes} packs={packs} />}
    </div>
  );
}
