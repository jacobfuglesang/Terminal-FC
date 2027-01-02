"use client";

// Ett panel: henter tallene, viser dem, og har knappene for KI, CSV, bredde, full skjerm og lukking.
import Link from "next/link";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { finnKmd } from "@/lib/term/kommandoer";
import type { Bredde, PanelT, Svar } from "@/lib/term/typer";
import { naar, somTekst } from "@/lib/term/vis";
import Innhold from "./Innhold";
import { lastNed, useLager } from "./Lager";
import { Ikon } from "./Ramme";

const IK = { ki: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z", csv: "M12 4v11M7.5 11L12 15.5 16.5 11M5 20h14", bredde: "M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4", full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", mer: "M5 12h.01M12 12h.01M19 12h.01", lukk: "M6 6l12 12M18 6L6 18" };
// Paneler der tallene endrer seg i løpet av dagen, hentes oftere
const RASKE = new Set(["WEI", "MON", "GP", "MOST", "IMAP", "FXC", "CMDTY", "PORT", "DES", "ALRT", "CF", "INNS", "RED"]), KURSER = new Set(["WEI", "MON", "GP", "MOST", "IMAP", "FXC", "CMDTY", "PORT", "DES"]), ALDRI = new Set(["KI", "HJELP", "KUNN", "ECST", "KURSET"]);
const BREDDER: Bredde[] = [4, 6, 8, 12], STATISK: Record<string, Svar> = { HJELP: { tittel: "Kommandoer og hurtigtaster", kol: [], rader: [], kilde: "" }, KI: { tittel: "Spør KI", kol: [], rader: [], kilde: "Groq, gratisplanen", merk: "KI kan ta feil, og gir ikke råd om å kjøpe eller selge. Gratisgrensen er omtrent 100 spørsmål om dagen." } };

function SporKi({ svar, lukk }: { svar: Svar; lukk: () => void }) {
  const [q, setQ] = useState(""), [s, setS] = useState<{ tekst: string; modell?: string } | null>(null), [feil, setFeil] = useState(""), [opptatt, setOpptatt] = useState(false), [kopi, setKopi] = useState(""), ref = useRef<HTMLDivElement>(null);
  const tekst = somTekst(svar);
  useEffect(() => { const f = document.activeElement as HTMLElement | null; ref.current?.querySelector("input")?.focus(); return () => f?.focus?.(); }, []);
  const spor = async (x: string) => {
    if (!x.trim() || opptatt) return;
    setOpptatt(true); setFeil(""); setS(null); setQ(x);
    try { const r = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: x, panel: { tittel: svar.tittel, tekst } }) }); if (r.status === 401) { window.location.href = "/login"; return; } const j = await r.json(); if (!r.ok) throw new Error(j.error); setS({ tekst: j.answer, modell: j.model }); } catch (e) { setFeil(e instanceof Error && e.message ? e.message : "Fikk ikke svar. Prøv igjen om litt."); } finally { setOpptatt(false); }
  };
  const kopier = async () => { const t = `${tekst}\n\nTallene er fra min egen terminal.`; try { await navigator.clipboard.writeText(t); setKopi("Kopiert. Lim det inn i Claude."); } catch { setKopi("Nettleseren ga ikke lov til å kopiere."); } };
  return (
    <div className="tz-ki" ref={ref} role="group" aria-label={`Spør KI om ${svar.tittel}`} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); lukk(); } }}>
      <form className="tz-skjema" onSubmit={(e) => { e.preventDefault(); void spor(q); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Spør om tallene i panelet" aria-label="Spørsmål til KI" maxLength={500} style={{ flex: 1, minWidth: 150 }} /><button type="submit" className="tz-kn hoved" disabled={opptatt}>{opptatt ? "Tenker …" : "Spør"}</button><button type="button" className="tz-kn" onClick={kopier}>Kopier tallene</button></form>
      {!s && !opptatt && <div className="tz-brikker">{["Hva er det viktigste her?", "Forklar tallene enkelt.", "Hva bør jeg undersøke videre?"].map((x) => <button type="button" key={x} onClick={() => void spor(x)}>{x}</button>)}</div>}
      <div aria-live="polite">{kopi && <p className="tz-merk">{kopi}</p>}{feil && <p className="tz-feil">{feil}</p>}{s && <><div className="tz-svar">{s.tekst}</div><p className="tz-merk">Svar fra {s.modell}. KI kan ta feil, så sjekk tallene i panelet.</p></>}</div>
    </div>
  );
}

function PanelI({ p, skjerm, sym, nr, antall }: { p: PanelT; skjerm: string; sym?: string; nr: number; antall: number }) {
  const l = useLager(), k = finnKmd(p.k)!, s = p.s === "*" ? sym : p.s;
  const [svar, setSvar] = useState<Svar | null>(STATISK[p.k] ?? null), [feil, setFeil] = useState(""), [laster, setLaster] = useState(false), [full, setFull] = useState(false), [ki, setKi] = useState(false), [meny, setMeny] = useState(false), [blink, setBlink] = useState(false), [synlig, setSynlig] = useState(false);
  const ref = useRef<HTMLElement>(null), nokkel = `${p.k}|${s ?? ""}|${p.a ?? ""}|${p.fane ?? ""}`, sist = useRef(0), nr0 = useRef(0), id = `${skjerm}:${p.id}`, { husk, endre, sett } = l;

  const hent = useCallback(async () => {
    if (STATISK[p.k]) return;
    const n = ++nr0.current; setLaster(true); sist.current = Date.now();
    try {
      const u = new URLSearchParams(); if (s) u.set("s", s); if (p.a) u.set("a", p.a); if (p.fane) u.set("f", p.fane);
      const r = await fetch(`/api/term/${encodeURIComponent(p.k)}?${u}`);
      if (r.status === 401) { window.location.href = `/login?neste=${encodeURIComponent(window.location.pathname)}`; return; }
      const j = await r.json(); if (n !== nr0.current) return;
      if (!r.ok) throw new Error(j.error);
      setSvar(j); setFeil(""); husk(id, j);
    } catch (e) { if (n === nr0.current) setFeil(e instanceof Error && e.message && !/fetch|JSON/i.test(e.message) ? e.message : "Fikk ikke kontakt med serveren."); } finally { if (n === nr0.current) setLaster(false); }
  }, [p.k, p.a, p.fane, s, id, husk]);
  // Hentes først når panelet nærmer seg skjermen, og på nytt når du bytter selskap eller fane
  useEffect(() => { const e = ref.current; if (!e) return; const o = new IntersectionObserver((x) => { if (x.some((y) => y.isIntersecting)) { setSynlig(true); o.disconnect(); } }, { rootMargin: "500px" }); o.observe(e); return () => o.disconnect(); }, []);
  useEffect(() => { if (synlig) void hent(); }, [synlig, nokkel, hent]);
  useEffect(() => {
    if (ALDRI.has(p.k) || !synlig) return;
    const g = RASKE.has(p.k) ? 120_000 : 600_000, f = () => { if (document.visibilityState === "visible" && Date.now() - sist.current >= g - 2000) void hent(); };
    const i = setInterval(f, 30_000); document.addEventListener("visibilitychange", f);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", f); };
  }, [p.k, synlig, hent]);
  useEffect(() => { if (l.blink?.id !== p.id || Date.now() - l.blink.n > 2000) return; ref.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" }); setBlink(true); const t = setTimeout(() => setBlink(false), 1400); return () => clearTimeout(t); }, [l.blink, p.id]);
  useEffect(() => { if (!full) return; const f = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); }; document.addEventListener("keydown", f); document.body.style.overflow = "hidden"; return () => { document.removeEventListener("keydown", f); document.body.style.overflow = ""; }; }, [full]);
  useEffect(() => { if (!meny) return; const f = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.(".tz-mer")) setMeny(false); }; const t = (e: KeyboardEvent) => { if (e.key === "Escape") setMeny(false); }; document.addEventListener("pointerdown", f); document.addEventListener("keydown", t); return () => { document.removeEventListener("pointerdown", f); document.removeEventListener("keydown", t); }; }, [meny]);

  const flytt = (d: number) => sett(skjerm, (x) => { const i = x.findIndex((y) => y.id === p.id), j = i + d; if (i < 0 || j < 0 || j >= x.length) return x; const ny = [...x]; [ny[i], ny[j]] = [ny[j], ny[i]]; return ny; });
  const bredde = (d: number) => { const i = BREDDER.indexOf(p.b); endre(skjerm, p.id, { b: BREDDER[Math.max(0, Math.min(3, i + d))] }); };
  const kanKi = !STATISK[p.k] && !!svar && (svar.rader.length > 0 || !!(svar.ekstra as { tekst?: string })?.tekst), kanCsv = !!svar?.rader.length && p.k !== "KUNN" && p.k !== "BRIEF";
  const lastCsv = () => { if (svar) { lastNed(svar); l.meld(`Lastet ned ${svar.tittel}.`); } };
  const Valg = ({ t, f, av }: { t: string; f: () => void; av?: boolean }) => <button type="button" role="menuitem" disabled={av} onClick={() => { setMeny(false); f(); }}>{t}</button>;
  // Lengste vanlige pause på Oslo Børs er fem dager (jul og påske)
  const gammelt = svar?.hentet && svar.hentet.length > 10 && KURSER.has(p.k) && Date.now() - Date.parse(svar.hentet) > 6 * 864e5;
  return (
    <section ref={ref} data-panel={id} className={`tz-p${full ? " full" : ""}${blink ? " blink" : ""}`} style={{ "--b": p.b } as React.CSSProperties} aria-labelledby={`h-${p.id}`} aria-busy={laster}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("text/tz-panel")) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } }} onDrop={(e) => { const fra = e.dataTransfer.getData("text/tz-panel"); if (!fra || fra === p.id) return; e.preventDefault(); sett(skjerm, (x) => { const a = x.find((y) => y.id === fra); if (!a) return x; const u = x.filter((y) => y.id !== fra), i = u.findIndex((y) => y.id === p.id), fi = x.findIndex((y) => y.id === fra), ti = x.findIndex((y) => y.id === p.id); u.splice(fi < ti ? i + 1 : i, 0, a); return u; }); }}>
      <div className="tz-ph" draggable={!full} onDragStart={(e) => { e.dataTransfer.setData("text/tz-panel", p.id); e.dataTransfer.effectAllowed = "move"; }}>
        <span className="tz-kode">{p.k}</span><h2 id={`h-${p.id}`} title={svar?.tittel}>{svar?.tittel ?? k.navn}</h2>
        {kanKi && <button type="button" className="tz-ik" title="Spør KI om tallene" aria-label="Spør KI om tallene" aria-expanded={ki} onClick={() => setKi(!ki)}><Ikon d={IK.ki} n={14} /></button>}
        {kanCsv && <button type="button" className="tz-ik pc" title="Last ned som CSV" aria-label="Last ned som CSV" onClick={lastCsv}><Ikon d={IK.csv} n={14} /></button>}
        {!full && <button type="button" className="tz-ik pc" title="Endre bredden" aria-label="Endre bredden" onClick={() => endre(skjerm, p.id, { b: BREDDER[(BREDDER.indexOf(p.b) + 1) % 4] })}><Ikon d={IK.bredde} n={14} /></button>}
        <button type="button" className="tz-ik pc" title={full ? "Lukk full skjerm (Esc)" : "Full skjerm"} aria-label={full ? "Lukk full skjerm" : "Full skjerm"} aria-pressed={full} onClick={() => setFull(!full)}><Ikon d={IK.full} n={14} /></button>
        <div className="tz-mer"><button type="button" className="tz-ik" title="Flere valg" aria-label="Flere valg" aria-haspopup="menu" aria-expanded={meny} onClick={() => setMeny(!meny)}><Ikon d={IK.mer} n={16} /></button>
          {meny && <div role="menu" className="tz-pmeny"><Valg t="Hent på nytt" f={() => void hent()} av={!!STATISK[p.k]} /><Valg t={full ? "Lukk full skjerm" : "Full skjerm"} f={() => setFull(!full)} /><Valg t="Last ned CSV" f={lastCsv} av={!kanCsv} /><div className="pc"><Valg t="Bredere" f={() => bredde(1)} av={p.b === 12} /><Valg t="Smalere" f={() => bredde(-1)} av={p.b === 4} /></div><Valg t="Flytt fram" f={() => flytt(-1)} av={nr === 0} /><Valg t="Flytt bakover" f={() => flytt(1)} av={nr === antall - 1} /></div>}</div>
        <button type="button" className="tz-ik" title={full ? "Lukk full skjerm" : "Lukk panelet"} aria-label={full ? "Lukk full skjerm" : `Lukk ${svar?.tittel ?? k.navn}`} onClick={() => { if (full) setFull(false); else { sett(skjerm, (x) => x.filter((y) => y.id !== p.id)); l.meld(`Lukket ${k.navn.toLowerCase()}. Skriv ${p.k} for å få det tilbake.`); } }}><Ikon d={IK.lukk} n={15} /></button>
      </div>
      {(svar?.faner || svar?.liste) && <div className="tz-faner">{svar.faner?.map((f) => <button type="button" key={f.id} aria-pressed={f.id === (p.fane && svar.faner!.some((x) => x.id === p.fane) ? p.fane : svar.fane)} onClick={() => endre(skjerm, p.id, { fane: f.id })}>{f.navn}</button>)}{svar.liste && <select aria-label={svar.liste.navn} value={p.a && svar.liste.valg.some((v) => v.id === p.a) ? p.a : svar.liste.verdi} onChange={(e) => endre(skjerm, p.id, { a: e.target.value })}>{svar.liste.valg.map((v) => <option key={v.id} value={v.id}>{v.navn}</option>)}</select>}</div>}
      {ki && svar && <SporKi svar={svar} lukk={() => setKi(false)} />}
      <div className="tz-kropp" data-laster={laster && !!svar}>
        {svar ? <Innhold p={p} svar={svar} endre={(x) => endre(skjerm, p.id, x)} hent={() => void hent()} full={full} /> : feil ? <div className="tz-tom"><p>{feil}</p><button type="button" className="tz-kn" onClick={() => void hent()}>Prøv igjen</button></div> : <div className="tz-skjelett" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div>}
      </div>
      {svar?.merk && (svar.rader.length > 0 || STATISK[p.k]) && <p className="tz-merk">{svar.merk}</p>}
      <div className="tz-pf">{feil && svar ? <span className="tz-advar">Fikk ikke nye tall. Viser de forrige.</span> : gammelt ? <span className="tz-advar">Tallene er gamle.</span> : null}<span>{svar?.kilde ? <>Kilde: {svar.kildeUrl ? <a href={svar.kildeUrl} target="_blank" rel="noopener noreferrer">{svar.kilde}</a> : svar.kilde}{svar.hentet ? ` · ${naar(svar.hentet)}` : ""}</> : ""}</span>{svar?.side && <Link href={svar.side.href}>{svar.side.navn} →</Link>}</div>
    </section>
  );
}
export default memo(PanelI);
