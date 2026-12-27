import "server-only";

// shwerni ai agent: who the agent talks to, from the website session only (never the message or
// the history). the mode picks the tools and the instructions (AGENT_MODE_TOOLS, prompt.ts):
// a guest (no session), a client (role USER), a consultant (role OWNER with a platform consultant)
// or another account. a signed-in client books with the session's id, and its name and phone when
// they fit the booking's schemas. a guest is the hash of the agent's own guest cookie (a random id,
// never the preview cookie, which every tester shares), for the guest's daily message cap

// packages
import { createHash, randomBytes } from "node:crypto";

// schemas
import { schemas } from "@/schemas/schemas";

// prisma data
import { getAgentConsultantCid } from "@/data/ai-agent/identity";

// prisma types
import { UserRole } from "@/lib/generated/prisma/enums";

// constants
import { GUEST_COOKIE_DAYS } from "@/constants/ai-agent/limits";

// utils
import { phoneNumber } from "@/utils";

// lib
import { sessionUser } from "@/lib/auth/guards";
import { getClientIp } from "@/lib/rate-limit";

// types
import type { AgentMode } from "@/lib/ai-agent/schemas";

export type AgentClient = {
  mode: AgentMode;
  // the session's user id, null for a guest
  userId: string | null;
  // the session's name and phone (digits) when they fit the booking's schemas, else null
  name: string | null;
  phone: string | null;
  // sha256 of the guest cookie, null without one
  guestKey: string | null;
  ip: string;
  // the session's platform consultant (consultant mode only, else null): every consultant read is
  // scoped to it, never to a cid from the model or the history
  cid: number | null;
};

// a guest id: 32 base64url characters (24 random bytes)
const GUEST_ID = /^[A-Za-z0-9_-]{32}$/;

export const isGuestId = (value: string | undefined): value is string => !!value && GUEST_ID.test(value);

export const newGuestId = () => randomBytes(24).toString("base64url");

export const guestKeyOf = (guestId: string) => createHash("sha256").update(guestId).digest("hex");

// the guest cookie's options: only the agent's paths read it
export const guestCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/shwerni-ai-agent",
  maxAge: GUEST_COOKIE_DAYS * 24 * 60 * 60,
});

/**
 * the mode of a session: no user → guest; USER → client; OWNER with a platform consultant (not a
 * center's) → consultant; any other account → other
 * @param user the session's user, or null
 */
export async function agentModeOf(user: { id: string; role?: UserRole | null } | null): Promise<AgentMode> {
  return (await agentIdentityOf(user)).mode;
}

/**
 * the mode of a session and, in consultant mode, its platform consultant's cid
 * @param user the session's user, or null
 */
async function agentIdentityOf(
  user: { id: string; role?: UserRole | null } | null,
): Promise<{ mode: AgentMode; cid: number | null }> {
  if (!user) return { mode: "guest", cid: null };
  if (user.role === UserRole.USER) return { mode: "client", cid: null };
  if (user.role === UserRole.OWNER) {
    const cid = await getAgentConsultantCid(user.id);
    if (cid !== null) return { mode: "consultant", cid };
  }
  return { mode: "other", cid: null };
}

/**
 * the client of this request
 * @param guestId the guest cookie's value (ignored unless it is a guest id)
 */
export async function getAgentClient(guestId: string | undefined): Promise<AgentClient> {
  const [user, ip] = await Promise.all([sessionUser(), getClientIp()]);
  const { mode, cid } = await agentIdentityOf(user);

  const name = user?.name ? schemas.name.safeParse(user.name) : null;
  const phone = user?.phone ? phoneNumber(user.phone) : "";

  return {
    mode,
    userId: user?.id ?? null,
    name: name?.success ? name.data : null,
    phone: user && schemas.phone.safeParse(phone).success ? phone : null,
    guestKey: isGuestId(guestId) ? guestKeyOf(guestId) : null,
    ip,
    cid,
  };
}
