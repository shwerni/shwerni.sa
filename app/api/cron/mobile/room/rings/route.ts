// packages
import { NextResponse } from "next/server";

// lib
import { isCronRequest } from "@/lib/api/routes/cron-auth";
import { sweepExpiredRings } from "@/lib/api/room/call-ring";

// every minute (vercel.json): the voip rings that ran out unanswered (45 seconds) get their
// missed call "مكالمة فائتة". a cancel before that is sent by the livekit webhook
async function sweepRings(req: Request) {
  // guard
  if (!isCronRequest(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  try {
    return NextResponse.json(await sweepExpiredRings());
  } catch (error) {
    console.error("[cron-rings]", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "failed to sweep rings" }, { status: 500 });
  }
}

// vercel cron always invokes via GET; POST for manual testing
export const GET = sweepRings;
export const POST = sweepRings;
