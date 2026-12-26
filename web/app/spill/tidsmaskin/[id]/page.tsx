import Link from "next/link";
import { notFound } from "next/navigation";
import TmSkjema from "@/components/spill/TmSkjema";
import { apen, fasit } from "@/lib/spill/tidsmaskin";
import { sidetilstand } from "@/lib/spill/tilstand";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tidsmaskin" };

export default async function Situasjon({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await sidetilstand(), s = await apen(id);
  if (!s) notFound();
  return (
    <div className="g-smal">
      <div className="g-tittel"><p className="g-sti"><Link href="/spill/tidsmaskin">Tidsmaskin</Link></p><h1>{s.alias}</h1></div>
      <TmSkjema s={s} start={await fasit(id, t.tm)} />
    </div>
  );
}
