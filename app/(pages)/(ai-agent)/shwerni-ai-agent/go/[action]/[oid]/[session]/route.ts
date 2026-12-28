// React & Next
import { NextResponse, type NextRequest } from "next/server";

// lib
import { errorLineOf } from "@/lib/ai-agent/usage";
import { getAgentClient } from "@/lib/ai-agent/client";
import { hasAgentAccess } from "@/lib/ai-agent/preview";
import { dbOrderSource, orderLink, withinOrderLookups } from "@/lib/ai-agent/orders";
import { consultantLink, dbConsultantSource, withinConsultantLookups } from "@/lib/ai-agent/consultant";
import {
  CONSULTANT_ACTIONS,
  ORDER_ACTIONS,
  type AgentConsultantAction,
  type AgentOrderAction,
} from "@/lib/ai-agent/schemas";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

// constants
import { AGENT_LOGIN_URL } from "@/constants/ai-agent/copy";
import { AI_AGENT_GO_BURST, GUEST_COOKIE, PREVIEW_COOKIE } from "@/constants/ai-agent/limits";

// utils
import { timeZone } from "@/utils/date";

// never cached, and the target (a meeting link holds the client's token) never leaks as a referrer
const HEADERS = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

// not the client's order, no such order, a button the order doesn't allow now: one same answer
const notFound = () => new NextResponse("Not Found", { status: 404, headers: HEADERS });
const tooMany = () => new NextResponse("Too Many Requests", { status: 429, headers: HEADERS });

const redirectTo = (path: string, request: NextRequest) => {
  const response = NextResponse.redirect(new URL(path, request.nextUrl.origin), 303);
  for (const [key, value] of Object.entries(HEADERS)) response.headers.set(key, value);
  return response;
};

const isAction = (value: string): value is AgentOrderAction => (ORDER_ACTIONS as readonly string[]).includes(value);
const isConsultantAction = (value: string): value is AgentConsultantAction =>
  (CONSULTANT_ACTIONS as readonly string[]).includes(value);

// a positive whole number of at most `digits` digits, else null
const positive = (value: string, digits: number) =>
  new RegExp(`^[1-9]\\d{0,${digits - 1}}$`).test(value) ? Number(value) : null;

type Props = { params: Promise<{ action: string; oid: string; session: string }> };

// GET /shwerni-ai-agent/go/<action>/<oid>/<session>: an order card's button (OrderDetails, the
// consultant's session cards). it checks everything again before it redirects: the preview cookie,
// the session (a client's buttons: a signed-in client only; cjoin and cchat: a signed-in platform
// consultant only, never by the link alone), the order being the asker's own (the same queries as
// the tools: the client's ownership, or the session consultant's cid) and the button being allowed
// now (orderLink, consultantLink). each redirect counts as a lookup of that mode
export async function GET(request: NextRequest, { params }: Props) {
  if (!hasAgentAccess(request.cookies.get(PREVIEW_COOKIE)?.value)) return notFound();

  // burst limit per ip
  const ip = await getClientIp();
  if (!(await rateLimit(`ai-agent:go:${ip}`, AI_AGENT_GO_BURST))) return tooMany();

  const { action, oid: rawOid, session: rawSession } = await params;
  // within postgres int (Order.oid)
  const oid = positive(rawOid, 9);
  const session = positive(rawSession, 3);
  if ((!isAction(action) && !isConsultantAction(action)) || oid === null || session === null) return notFound();

  // the session decides who asks (never the link): signed out → sign in, then back to the agent
  const client = await getAgentClient(request.cookies.get(GUEST_COOKIE)?.value);
  if (client.mode === "guest") return redirectTo(AGENT_LOGIN_URL, request);

  try {
    // the consultant's buttons: his login and his own cid only
    if (isConsultantAction(action)) {
      if (client.mode !== "consultant" || !client.userId || !client.cid) return notFound();
      if (!(await withinConsultantLookups(client.userId))) return tooMany();
      const order = await dbConsultantSource.order(client.cid, oid);
      const target = order ? consultantLink(order, action, session, timeZone()) : null;
      return target ? redirectTo(target, request) : notFound();
    }

    if (!isAction(action) || client.mode !== "client" || !client.userId) return notFound();
    if (!(await withinOrderLookups(client.userId))) return tooMany();
    const order = await dbOrderSource.one(client.userId, oid);
    const target = order ? orderLink(order, action, session, timeZone()) : null;
    return target ? redirectTo(target, request) : notFound();
  } catch (error) {
    console.error(`[ai-agent] go: ${errorLineOf(error)}`);
    return new NextResponse("Server Error", { status: 500, headers: HEADERS });
  }
}
