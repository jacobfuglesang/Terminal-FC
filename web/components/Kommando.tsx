"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Card, Tile } from "@/lib/fc";
import FcRing, { type RingState } from "@/components/FcRing";
import { CardView, TileView } from "@/components/FcCards";
import Markdown from "@/components/Markdown";

type Answer = { q: string; a?: string; error?: string; cards: Card[]; model?: string; used?: string[] };


// Tale: gjør markdown om til setninger som kan leses høyt
function sentences(md: string): string[] {
  const t = md.replace(/\r/g, "").split("\n").map((l) => l.trim().replace(/^[-*•]\s+/, "").replace(/^\d+\.\s+/, "").replace(/^#{1,4}\s+(.*)$/, "$1.")).filter(Boolean).join(" ")
    .replace(/\*\*/g, "").replace(/\s+%/g, " prosent").replace(/\bUSD\b/g, "dollar").replace(/\bNOK\b/g, "kroner").replace(/(\d)\s(\d{3})/g, "$1$2").replace(/−/g, "minus ");
  return t.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
}

function greeting(d: Date) {
  const h = Number(new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", hour12: false }).format(d));
  return h < 5 ? "God natt" : h < 10 ? "God morgen" : h < 14 ? "God dag" : h < 18 ? "God ettermiddag" : "God kveld";
}

/** Oslo Børs: hverdager 09.00–16.20, sluttauksjon til 16.30 (helligdager er ikke tatt med). */
function market(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Oslo", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  const wd = p.weekday as string;
  const weekend = wd === "Sat" || wd === "Sun";
  if (!weekend && m >= 540 && m < 980) return "Oslo Børs er åpen";
  if (!weekend && m >= 980 && m < 990) return "Sluttauksjon på Oslo Børs";
  if (!weekend && m < 540) return "Oslo Børs åpner kl. 09.00";
  return wd === "Fri" || wd === "Sat" || weekend ? "Oslo Børs er stengt · åpner mandag kl. 09.00" : "Oslo Børs er stengt · åpner i morgen kl. 09.00";
}

type Rec = { start: () => void; stop: () => void; abort: () => void; lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

export default function Kommando({ initialTiles }: { initialTiles: Tile[] }) {
  const [tiles, setTiles] = useState(initialTiles);
  const [now, setNow] = useState<Date | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [canListen, setCanListen] = useState(false);
  const [log, setLog] = useState<Answer[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const rec = useRef<Rec | null>(null);
  const voice = useRef<SpeechSynthesisVoice | null>(null);
  const queue = useRef<string[]>([]);

  // Klokke og live-tall
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    const l = setInterval(() => {
      fetch("/api/fc", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => d?.tiles && setTiles(d.tiles)).catch(() => {});
    }, 60_000);
    return () => { clearInterval(t); clearInterval(l); };
  }, []);

  // Stemmer og innstilling for opplesning
  useEffect(() => {
    try { setVoiceOn(localStorage.getItem("fc-voice") !== "0"); } catch { /* ingen lagring */ }
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setCanListen(!!(W.SpeechRecognition || W.webkitSpeechRecognition));
    if (!("speechSynthesis" in window)) return;
    const pick = () => { voice.current = window.speechSynthesis.getVoices().find((v) => /^(nb|no|nn)(-|_|$)/i.test(v.lang)) ?? null; };
    pick();
    window.speechSynthesis.addEventListener("voiceschanged", pick);
    return () => { window.speechSynthesis.removeEventListener("voiceschanged", pick); window.speechSynthesis.cancel(); };
  }, []);

  const stopSpeech = useCallback(() => {
    queue.current = [];
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speakNext = useCallback(() => {
    const s = queue.current.shift();
    if (!s) { setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(s);
    u.lang = voice.current?.lang ?? "nb-NO";
    if (voice.current) u.voice = voice.current;
    u.rate = 1.03;
    u.onend = () => speakNext();
    u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);

  const speak = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    queue.current = sentences(text);
    setSpeaking(true);
    speakNext();
  }, [speakNext]);

  const ask = useCallback(async (question: string, spoken = false) => {
    const text = question.trim();
    if (text.length < 2 || busy) return;
    stopSpeech();
    setBusy(true);
    setQ("");
    setSearchOpen(false);
    setLog((l) => [{ q: text, cards: [] }, ...l].slice(0, 6));
    try {
      const r = await fetch("/api/fc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text }) });
      const d = await r.json().catch(() => ({}));
      const item: Answer = { q: text, a: d.answer, error: r.ok ? undefined : d.error || "Noe gikk galt.", cards: d.cards ?? [], model: d.model, used: d.used };
      setLog((l) => [item, ...l.slice(1)]);
      if (d.answer && (voiceOn || spoken)) speak(d.answer);
    } catch {
      setLog((l) => [{ q: text, error: "Fikk ikke kontakt med serveren.", cards: [] }, ...l.slice(1)]);
    } finally {
      setBusy(false);
    }
  }, [busy, speak, stopSpeech, voiceOn]);

  const listen = useCallback(() => {
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const R = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!R) return;
    if (listening) { rec.current?.stop(); return; }
    stopSpeech();
    const r = new R();
    r.lang = "nb-NO";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) {
        t += e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = t;
      }
      setQ(t);
    };
    r.onerror = () => setListening(false);
    r.onend = () => {
      setListening(false);
      if (finalText.trim()) ask(finalText, true);
    };
    rec.current = r;
    setListening(true);
    r.start();
  }, [ask, listening, stopSpeech]);

  const compact = log.length > 0;

  // Når søkefeltet åpnes igjen (trykk på ringen), settes markøren rett i det
  useEffect(() => {
    if (searchOpen) input.current?.focus();
  }, [searchOpen]);

  // Snarveier: / for å skrive, Esc for å stoppe opplesning og lukke søkefeltet
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        if (compact) setSearchOpen(true);
        else input.current?.focus();
      }
      if (e.key === "Escape") {
        stopSpeech();
        if (compact) setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [stopSpeech, compact]);

  const state: RingState = busy ? "think" : speaking ? "speak" : "idle";
  const label = busy ? "Tenker …" : speaking ? "Snakker" : listening ? "Lytter …" : "Klar";
  const toggleVoice = () => {
    const v = !voiceOn;
    setVoiceOn(v);
    if (!v) stopSpeech();
    try { localStorage.setItem("fc-voice", v ? "1" : "0"); } catch { /* ingen lagring */ }
  };

  return (
    <div className={`fc-page${compact ? " fc-compact" : ""}${compact && searchOpen ? " fc-searching" : ""}`}>
      <Link href="/" className="fc-back" aria-label="Til den vanlige terminalen">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        Terminal
      </Link>

      {!compact && (
      <header className="fc-head">
        <div className="fc-hello">{now ? greeting(now) : "\u00a0"}</div>
        <div className="fc-sub">
          {now ? (
            <>
              <span className="fc-clock">{new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(now)}</span>
              {" · "}{new Intl.DateTimeFormat("nb-NO", { timeZone: "Europe/Oslo", weekday: "long", day: "numeric", month: "long" }).format(now)}
              {" · "}<span className={market(now).includes("åpen") || market(now).includes("auksjon") ? "fc-open" : ""}>{market(now)}</span>
            </>
          ) : "\u00a0"}
        </div>
      </header>
      )}

      {compact ? (
        // Etter et spørsmål: liten ring oppe til venstre. Trykk på den for å stille et nytt spørsmål.
        <div className="fc-stage">
          <button type="button" className="fc-ringbtn" onClick={() => setSearchOpen((o) => !o)} aria-label={searchOpen ? "Skjul søkefeltet" : "Still et nytt spørsmål"} aria-expanded={searchOpen} title="Nytt spørsmål">
            <FcRing state={state} label={label} />
          </button>
        </div>
      ) : (
        <div className="fc-stage">
          <div className="fc-side fc-left">{tiles.slice(0, 2).map((t) => <TileView key={t.label} t={t} />)}</div>
          <FcRing state={state} label={label} />
          <div className="fc-side fc-right">{tiles.slice(2, 4).map((t) => <TileView key={t.label} t={t} />)}</div>
        </div>
      )}

      {(!compact || searchOpen) && (
      <form className="fc-search" onSubmit={(e) => { e.preventDefault(); ask(q); }} role="search">
        <label htmlFor="fc-q" className="sr">Spør assistenten</label>
        <input id="fc-q" ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={listening ? "Jeg lytter …" : ""} title="Trykk / for å skrive" autoComplete="off" autoFocus maxLength={500} />
        {canListen && (
          <button type="button" className={`fc-ib${listening ? " on" : ""}`} onClick={listen} aria-label={listening ? "Stopp lytting" : "Snakk inn spørsmålet"} aria-pressed={listening}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
        )}
        <button type="button" className={`fc-ib${voiceOn ? " on" : ""}`} onClick={toggleVoice} aria-label={voiceOn ? "Slå av opplesning" : "Slå på opplesning"} aria-pressed={voiceOn} title={voiceOn ? "Svarene leses høyt" : "Opplesning er av"}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z" />{voiceOn ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="M16 9l5 6M21 9l-5 6" />}</svg>
        </button>
        <button type="submit" className="fc-go" disabled={busy || q.trim().length < 2} aria-label="Send spørsmålet">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </form>
      )}

      {speaking && (
        <div className="fc-quick">
          <button type="button" className="fc-stop" onClick={stopSpeech}>Stopp opplesning</button>
        </div>
      )}

      <div className="fc-out" aria-live="polite">
        {log.map((x, i) => (
          <article key={log.length - i} className={`fc-answer${i ? " fc-old" : ""}`}>
            <div className="fc-q">{x.q}</div>
            {!x.a && !x.error && <div className="fc-wait"><span /><span /><span /> Henter data og tenker</div>}
            {x.error && <div className="fc-err">{x.error}</div>}
            {x.a && (
              <div className="fc-a">
                <Markdown text={x.a} />
                <div className="fc-meta">
                  {!speaking && i === 0 && <button type="button" className="fc-link" onClick={() => speak(x.a!)}>Les høyt</button>}
                  {x.used && x.used.length > 0 && <span> · Brukte: {x.used.join(" · ")}</span>}
                  {x.model && <span> · {x.model}</span>}
                </div>
              </div>
            )}
            {x.cards.length > 0 && <div className="fc-cards">{x.cards.map((c, j) => <CardView key={j} c={c} />)}</div>}
          </article>
        ))}
      </div>
      <p className="fc-foot">Svarene bygger på terminalens egne data og kunnskap. Ingen kjøps- eller salgsråd.</p>
    </div>
  );
}
