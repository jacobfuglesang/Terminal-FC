import Link from "next/link";
import { KAP, kapLabel } from "@/lib/spill/kap";

/** Lenke til kapitlet i «Aksjeanalyse fra grunnen» som forklarer dette. */
export default function Kap({ id, kort = false }: { id: string; kort?: boolean }) {
  if (!KAP[id]) return null;
  return <Link href={`/kurs/${id}?fra=spill`} className="g-kap" target="_blank" rel="noopener">{kapLabel(id)}{kort ? "" : `: ${KAP[id]}`}</Link>;
}
