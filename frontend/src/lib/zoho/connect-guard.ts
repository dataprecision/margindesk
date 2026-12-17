import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession, isAdmin } from "@/lib/auth/session";
import { ZOHO_CONNECT_COOKIE, type ZohoService } from "@/lib/zoho/connect-state";

/**
 * Zoho sends the browser back to a public URL, so the callback has to decide
 * for itself whether to act. It acts only when the request comes from a
 * signed-in owner or finance user who clicked Connect in Settings in this
 * browser within the last ten minutes. Anything else is sent back to Settings
 * before the code is exchanged or the stored connection is touched.
 *
 * Returns the response to send when the request is refused, or null to go on.
 */
export async function refuseZohoConnect(
  req: NextRequest,
  service: ZohoService,
  baseUrl: string
): Promise<NextResponse | null> {
  const refuse = (error: string, message: string) =>
    NextResponse.redirect(
      new URL(`/settings?error=${error}&message=${encodeURIComponent(message)}`, baseUrl)
    );

  const session = await getCurrentSession();
  if (!session?.user) {
    return refuse("not_signed_in", "Sign in, then connect Zoho again from Settings.");
  }
  if (!isAdmin(session.user.role)) {
    return refuse("not_allowed", "Only an owner or finance user can connect Zoho.");
  }

  const expected = req.cookies.get(ZOHO_CONNECT_COOKIE[service])?.value;
  const returned = req.nextUrl.searchParams.get("state");
  if (!expected || !returned || expected !== returned) {
    return refuse(
      "connect_expired",
      "This connection attempt did not start from Settings in this browser, or it took longer than ten minutes. Click Connect again."
    );
  }

  return null;
}
