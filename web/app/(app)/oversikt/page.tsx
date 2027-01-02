import Oversikt from "@/components/Oversikt";

export const dynamic = "force-dynamic";

export default async function Side({ searchParams }: { searchParams: Promise<{ kart?: string }> }) {
  return <Oversikt kart={(await searchParams).kart} sti="/oversikt" />;
}
