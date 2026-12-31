// React & Next
import type { NextRequest } from "next/server";

// auth
import { mobileAuth } from "@/lib/auth/mobile-auth";

// utils
import { HttpError } from "@/lib/api/http-error";

// prisma data
import { isAccountDeleted } from "@/data/account-state";

/**
 * resolves the signed-in mobile user from the request's session token
 * throws a 401 HttpError when there is no valid session - every notification
 * route uses this instead of trusting a client-supplied userId
 */
export async function requireMobileUser(request: NextRequest) {
  return (await requireMobileSession(request)).user;
}

/**
 * the signed-in mobile user, or null for a guest: no session token, an invalid one or a deleted
 * account. never a 401. only for the public reads guests may open (the app's guest browsing);
 * everything about a user, and every write, uses requireMobileUser
 */
export async function getMobileUser(request: NextRequest) {
  return (await readMobileSession(request))?.user ?? null;
}

/**
 * requireMobileUser with the session too ({ session, user }): for a route that must know which
 * app session made the request (a password change keeps it and ends the others)
 */
export async function requireMobileSession(request: NextRequest) {
  const session = await readMobileSession(request);
  if (!session) throw new HttpError("unauthorized", 401);
  return session;
}

// the request's valid session, or null
async function readMobileSession(request: NextRequest) {
  const sessionTokenHeader = request.headers.get("x-session-token");
  // console.log("[requireMobileUser] x-session-token present:", !!sessionTokenHeader);

  const headers = new Headers(request.headers);
  if (sessionTokenHeader) {
    headers.set("cookie", sessionTokenHeader);
  }

  const session = await mobileAuth.api.getSession({ headers });
  // console.log("[requireMobileUser] session result:", session ? `user=${session.user?.id}` : "null");

  if (!session?.user) return null;

  // a deleted (anonymized) account: its sessions are removed at deletion; refused here as well
  if (await isAccountDeleted(session.user.id)) return null;

  return session;
}
