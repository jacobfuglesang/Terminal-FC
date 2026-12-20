"use client";

import { useEffect, useRef } from "react";

export type RingState = "idle" | "think" | "speak";

// Den animerte ringen i kommandosenteret. Tegnet i SVG og drevet av én animasjonsløkke, så farten kan endres mykt
// (rolig når den venter, raskere når den tenker, pulserer når den snakker). Stopper ved «reduser bevegelse».
const C = 200; // senter i viewBox 400 x 400

function arc(r: number, a0: number, a1: number) {
  const p = (a: number) => [C + r * Math.cos(((a - 90) * Math.PI) / 180), C + r * Math.sin(((a - 90) * Math.PI) / 180)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

const TICKS = Array.from({ length: 120 }, (_, i) => i * 3);

export default function FcRing({ state, label }: { state: RingState; label: string }) {
  const g = useRef<(SVGGElement | null)[]>([]);
  const core = useRef<SVGCircleElement | null>(null);
  const glow = useRef<SVGCircleElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const st = useRef<RingState>(state);
  st.current = state;

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Rotasjonsfart (grader per sekund) per lag; negativt = mot klokka
    const base = [4, -9, 6, -16, 70];
    const ang = [0, 40, 10, 200, 0];
    let speed = 1;
    let pulse = 0;
    let last = performance.now();
    let raf = 0;

    // Partikler rundt ringen
    const cv = canvas.current;
    const ctx = cv?.getContext("2d") ?? null;
    const parts = Array.from({ length: 90 }, () => ({ a: Math.random() * Math.PI * 2, r: 0.32 + Math.random() * 0.2, s: (Math.random() - 0.5) * 0.06, z: Math.random() }));
    const resize = () => {
      if (!cv) return;
      const d = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = cv.clientWidth * d;
      cv.height = cv.clientHeight * d;
    };
    resize();
    window.addEventListener("resize", resize);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = st.current === "think" ? 3.2 : st.current === "speak" ? 1.6 : 1;
      speed += (target - speed) * Math.min(1, dt * 2.5);
      for (let i = 0; i < ang.length; i++) {
        ang[i] = (ang[i] + base[i] * speed * dt) % 360;
        g.current[i]?.setAttribute("transform", `rotate(${ang[i].toFixed(2)} ${C} ${C})`);
      }
      // Puls: tenkning gir jevn pust, snakking gir ujevn «stemme»
      const t = now / 1000;
      const p = st.current === "speak" ? 0.55 + 0.45 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1)) : st.current === "think" ? 0.5 + 0.5 * Math.sin(t * 4) : 0.25 + 0.1 * Math.sin(t * 1.2);
      pulse += (p - pulse) * Math.min(1, dt * 8);
      core.current?.setAttribute("r", (78 + pulse * 6).toFixed(2));
      glow.current?.setAttribute("opacity", (0.35 + pulse * 0.5).toFixed(3));

      if (ctx && cv) {
        const w = cv.width, h = cv.height, m = Math.min(w, h);
        ctx.clearRect(0, 0, w, h);
        for (const q of parts) {
          q.a += q.s * dt * speed;
          const x = w / 2 + Math.cos(q.a) * q.r * m * 1.15;
          const y = h / 2 + Math.sin(q.a) * q.r * m;
          ctx.fillStyle = `rgba(120, 220, 255, ${0.15 + q.z * 0.45})`;
          ctx.fillRect(x, y, 1 + q.z * 1.6, 1 + q.z * 1.6);
        }
      }
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div className="fc-ring" data-state={state} role="img" aria-label={`FC: ${label}`}>
      <canvas ref={canvas} className="fc-parts" aria-hidden="true" />
      <svg viewBox="0 0 400 400" aria-hidden="true">
        <defs>
          <radialGradient id="fcCore" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#16384c" />
            <stop offset="70%" stopColor="#0a1c28" />
            <stop offset="100%" stopColor="#06121b" />
          </radialGradient>
          <filter id="fcGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
          <filter id="fcSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12" /></filter>
          <pattern id="fcHex" width="10" height="17.32" patternUnits="userSpaceOnUse" patternTransform="scale(.9)">
            <path d="M5 0 L10 2.89 L10 8.66 L5 11.55 L0 8.66 L0 2.89 Z" fill="none" stroke="#1d4258" strokeWidth=".5" />
          </pattern>
        </defs>

        <circle ref={glow} cx={C} cy={C} r="118" fill="none" stroke="#3fd4ff" strokeWidth="18" filter="url(#fcSoft)" opacity=".4" />

        {/* 0: ytterste skala */}
        <g ref={(el) => { g.current[0] = el; }}>
          <circle cx={C} cy={C} r="176" fill="none" stroke="#2a6f8f" strokeWidth=".8" opacity=".6" />
          {TICKS.map((a) => {
            const long = a % 30 === 0;
            const r0 = long ? 166 : 170, r1 = 176;
            const rad = ((a - 90) * Math.PI) / 180;
            return <line key={a} x1={C + r0 * Math.cos(rad)} y1={C + r0 * Math.sin(rad)} x2={C + r1 * Math.cos(rad)} y2={C + r1 * Math.sin(rad)} stroke={long ? "#7fe3ff" : "#2f7da0"} strokeWidth={long ? 1.4 : 0.8} />;
          })}
          <path d={arc(184, 200, 214)} stroke="#ffb547" strokeWidth="3" fill="none" />
          <path d={arc(184, 20, 26)} stroke="#ffb547" strokeWidth="3" fill="none" />
        </g>

        {/* 1: lyse buesegmenter */}
        <g ref={(el) => { g.current[1] = el; }} filter="url(#fcGlow)">
          <path d={arc(154, 10, 95)} stroke="#4fdcff" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d={arc(154, 130, 170)} stroke="#4fdcff" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".8" />
          <path d={arc(154, 205, 300)} stroke="#4fdcff" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d={arc(154, 320, 345)} stroke="#9ff0ff" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".7" />
          <path d={arc(162, 60, 140)} stroke="#2a8fb8" strokeWidth="1.5" fill="none" />
          <path d={arc(162, 240, 330)} stroke="#2a8fb8" strokeWidth="1.5" fill="none" />
        </g>

        {/* 2: prikket ring */}
        <g ref={(el) => { g.current[2] = el; }}>
          <circle cx={C} cy={C} r="140" fill="none" stroke="#56c8ef" strokeWidth="2.2" strokeDasharray="1.5 6" opacity=".9" />
          <path d={arc(132, 300, 20)} stroke="#ffb547" strokeWidth="2" fill="none" opacity=".85" />
        </g>

        {/* 3: tykk indre ring med hull */}
        <g ref={(el) => { g.current[3] = el; }} filter="url(#fcGlow)">
          <path d={arc(118, 0, 110)} stroke="#33c6f5" strokeWidth="9" fill="none" opacity=".9" />
          <path d={arc(118, 125, 235)} stroke="#33c6f5" strokeWidth="9" fill="none" opacity=".75" />
          <path d={arc(118, 250, 350)} stroke="#33c6f5" strokeWidth="9" fill="none" opacity=".9" />
          <circle cx={C} cy={C} r="104" fill="none" stroke="#1f6c8d" strokeWidth="1" />
        </g>

        {/* 4: rask skannerbue */}
        <g ref={(el) => { g.current[4] = el; }}>
          <path d={arc(96, 0, 40)} stroke="#c9f6ff" strokeWidth="2.5" fill="none" strokeLinecap="round" filter="url(#fcGlow)" />
          <circle cx={C} cy={C} r="96" fill="none" stroke="#15435a" strokeWidth="1" />
        </g>

        <circle ref={core} cx={C} cy={C} r="80" fill="url(#fcCore)" stroke="#2b88ad" strokeWidth="1" />
        <circle cx={C} cy={C} r="78" fill="url(#fcHex)" opacity=".55" />
      </svg>
      <div className="fc-core-text" aria-hidden="true">
        <div className="fc-logo">FC</div>
        <div className="fc-state">{label}</div>
      </div>
    </div>
  );
}
