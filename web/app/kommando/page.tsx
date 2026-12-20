import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AutoLock from "@/components/AutoLock";
import Kommando from "@/components/Kommando";
import { liveTiles } from "@/lib/fc";
import { COOKIE, idleMinutes, verifySession } from "@/lib/session";
import "./kommando.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "FC · Terminal FC" };

// Kommandosenteret: startsiden etter innlogging på PC. Logoen i sidemenyen leder hit.
export default async function KommandoPage() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/login?neste=/kommando");
  const tiles = await liveTiles().catch(() => []);
  return (
    <>
      <AutoLock idleMinutes={idleMinutes()} />
      <Kommando initialTiles={tiles} />
    </>
  );
}
