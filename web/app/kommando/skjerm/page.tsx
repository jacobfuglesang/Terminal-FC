import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AutoLock from "@/components/AutoLock";
import Kommando from "@/components/Kommando";
import { COOKIE, idleMinutes, verifySession } from "@/lib/session";
import "../kommando.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Storskjerm · Terminal FC" };

// Storskjermen: åpnes fra kommandosenteret på den andre skjermen. Viser ringen, søkefeltet og alle svarene.
export default async function Storskjerm() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/login?neste=/kommando/skjerm");
  return (
    <>
      <AutoLock idleMinutes={idleMinutes()} />
      <Kommando initialTiles={[]} mode="display" />
    </>
  );
}
