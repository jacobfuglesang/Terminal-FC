import { type NextRequest, NextResponse } from "next/server";
import { COOKIE, verifySession } from "@/lib/session";

// Innloggingen sjekkes her før noen side lages. Layoutene sjekker også, men de kjøres ikke på nytt ved alle sidebytter.
// API-ene sjekker innloggingen selv og svarer 401.
export async function proxy(req: NextRequest) {
  let ok = false;
  try {
    ok = await verifySession(req.cookies.get(COOKIE)?.value);
  } catch {
    ok = false;
  }
  if (ok) return NextResponse.next();
  const url = new URL("/login", req.url);
  if (req.nextUrl.pathname !== "/") url.searchParams.set("neste", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/|login$|_next/|.*\\.(?:png|jpg|jpeg|svg|ico|webp|webmanifest|css|js|map|txt|woff2)$).*)"],
};
