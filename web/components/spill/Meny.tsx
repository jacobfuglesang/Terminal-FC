"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const P = [["/spill", "Oversikt"], ["/spill/aksjer", "Aksjer"], ["/spill/kort", "Kjøpskort"], ["/spill/tidsmaskin", "Tidsmaskin"], ["/spill/oppdrag", "Oppdrag"], ["/spill/rapport", "Rapport"], ["/spill/regler", "Regler"]] as const;
export default function Meny() {
  const p = usePathname(), ref = useRef<HTMLElement>(null);
  const pa = (h: string) => (h === "/spill" ? p === h || p.startsWith("/spill/vurdering") : p.startsWith(h) || (h === "/spill/aksjer" && p.startsWith("/spill/aksje/")));
  useEffect(() => { const a = ref.current?.querySelector<HTMLElement>("[aria-current]"); if (a && ref.current) ref.current.scrollLeft = a.offsetLeft - 60; }, [p]);
  return <nav ref={ref} className="g-meny" aria-label="Spillet">{P.map(([h, n]) => <Link key={h} href={h} aria-current={pa(h) ? "page" : undefined}>{n}</Link>)}</nav>;
}
