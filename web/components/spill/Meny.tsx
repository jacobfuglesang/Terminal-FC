"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const P = [["/spill", "Oversikt"], ["/spill/aksjer", "Aksjer"], ["/spill/kort", "Kjøpskort"], ["/spill/tidsmaskin", "Tidsmaskin"], ["/spill/oppdrag", "Oppdrag"], ["/spill/rapport", "Rapport"], ["/spill/regler", "Regler"]] as const;
const O = ["/spill/opplaring", "Opplæring"] as const;
/** Sidene du trenger til sluttprøven. */
const PROVE: string[] = ["/spill/aksjer", "/spill/kort"];
export default function Meny({ bestatt, prove }: { bestatt: boolean; prove: boolean }) {
  const p = usePathname(), ref = useRef<HTMLElement>(null);
  const pa = (h: string) => (h === "/spill" ? p === h || p.startsWith("/spill/vurdering") : p.startsWith(h) || (h === "/spill/aksjer" && p.startsWith("/spill/aksje/")));
  useEffect(() => { const a = ref.current?.querySelector<HTMLElement>("[aria-current]"); if (a && ref.current) ref.current.scrollLeft = a.offsetLeft - 60; }, [p]);
  // Opplæringen står først til den er bestått, og sist etterpå
  const alle = bestatt ? [...P, O] : [O, ...P];
  return <nav ref={ref} className="g-meny" aria-label="Spillet">{alle.map(([h, n]) => bestatt || h === O[0] || (prove && PROVE.includes(h)) ? <Link key={h} href={h} aria-current={pa(h) ? "page" : undefined}>{n}</Link> : <span key={h} className="last" title="Låst til opplæringen er bestått">{n}<span className="g-skjult"> (låst)</span></span>)}</nav>;
}
