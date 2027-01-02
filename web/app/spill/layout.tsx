import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AutoLock from "@/components/AutoLock";
import Meny from "@/components/spill/Meny";
import { COOKIE, idleMinutes, verifySession } from "@/lib/session";
import { tilgang } from "@/lib/spill/opplaring/lager";
import { getUtseende } from "@/lib/term/oppsett";
import "./spill.css";

// Aksjespillet: egen layout som kurset, så det kan legges på hjemskjermen som en egen app.
export const metadata: Metadata = {
  title: { default: "Aksjespillet", template: "%s · Aksjespillet" },
  manifest: "/spill.webmanifest",
  appleWebApp: { capable: true, title: "Aksjespill", statusBarStyle: "black-translucent" },
  icons: { apple: "/spill-192.png" },
};
export const viewport: Viewport = { themeColor: "#0b0d10", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default async function SpillLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/login?neste=/spill");
  const [t, utseende] = await Promise.all([tilgang().catch(() => null), getUtseende()]);
  return (
    <div className="g-app" data-farge={utseende}>
      <AutoLock idleMinutes={idleMinutes()} />
      <header className="g-topp">
        <Link href="/spill" className="g-merke">Aksjespillet</Link>
        <Meny bestatt={!!t?.bestatt} prove={!!t?.prove} />
        <span className="g-hoyre"><Link href="/kurs">Hele kurset</Link><Link href="/">Terminal FC</Link></span>
      </header>
      <main className="g-main">{children}</main>
      <footer className="g-fot">Fiktive penger, ekte kurser fra Yahoo Finance med 15 minutters forsinkelse. Spillet er et læringsverktøy og gir ikke investeringsråd.</footer>
    </div>
  );
}
