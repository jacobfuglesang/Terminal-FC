import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AutoLock from "@/components/AutoLock";
import Meny from "@/components/spill/Meny";
import { COOKIE, idleMinutes, verifySession } from "@/lib/session";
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
  return (
    <div className="g-app">
      <AutoLock idleMinutes={idleMinutes()} />
      <header className="g-topp">
        <Link href="/spill" className="g-merke">Aksjespillet</Link>
        <Meny />
        <span className="g-hoyre"><Link href="/kurs">Kurset</Link><Link href="/">Terminal FC</Link></span>
      </header>
      <main className="g-main">{children}</main>
      <footer className="g-fot">Fiktive penger, ekte kurser fra Yahoo Finance med 15 minutters forsinkelse. Spillet er et læringsverktøy og gir ikke investeringsråd.</footer>
    </div>
  );
}
