// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { isValidPreviewKey, previewToken } from "@/lib/ai-agent/preview";

// constants
import { PREVIEW_COOKIE, PREVIEW_COOKIE_DAYS } from "@/constants/ai-agent/limits";

// GET /shwerni-ai-agent/unlock?preview=<key>: a valid key sets the preview cookie and goes to the
// page (the key leaves the url); anything else is a plain 404
export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get("preview");
  const token = previewToken();

  if (!token || !isValidPreviewKey(key)) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
    });
  }

  const response = NextResponse.redirect(new URL("/shwerni-ai-agent", request.nextUrl), 303);
  response.cookies.set(PREVIEW_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/shwerni-ai-agent",
    maxAge: PREVIEW_COOKIE_DAYS * 24 * 60 * 60,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
