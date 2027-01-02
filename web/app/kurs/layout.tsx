import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AutoLock from "@/components/AutoLock";
import { COOKIE, idleMinutes, verifySession } from "@/lib/session";
import { getUtseende } from "@/lib/term/oppsett";
import "katex/dist/katex.min.css";
import "./kurs.css";

// Kursappen: egen layout uten terminalmenyen, så den kan brukes som en egen app (også lagt på hjemskjermen).
export const metadata: Metadata = {
  title: "Aksjeanalyse fra grunnen",
  manifest: "/kurs.webmanifest",
  appleWebApp: { capable: true, title: "Aksjekurs", statusBarStyle: "black-translucent" },
  icons: { apple: "/kurs-192.png" },
};
export const viewport: Viewport = { themeColor: "#0b0d10", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default async function KursLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!(await verifySession(token))) redirect("/login?neste=/kurs");
  return (
    <div className="k-app" data-farge={await getUtseende()}>
      <AutoLock idleMinutes={idleMinutes()} />
      <header className="k-top">
        <Link href="/kurs" className="k-brand">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 19V6a2 2 0 0 1 2-2h12v15H6a2 2 0 0 0-2 2zM8 8h6M8 12h6" /></svg>
          Aksjeanalyse fra grunnen
        </Link>
        <Link href="/" className="k-term">Terminal FC</Link>
      </header>
      <main className="k-main">{children}</main>
    </div>
  );
}
