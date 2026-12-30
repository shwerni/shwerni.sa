// React & Next
import { Metadata } from "next";

// componenets
import SessionPick from "@/components/clients/sub-pages/sessions/sessions";
import { SessionLinkNotice } from "@/components/clients/sub-pages/sessions/session-notice";

// utils
import { meetingLabel } from "@/utils/date";
import { sessionPageState } from "@/utils/next-session";
import { dencryptionDigitsToUrl } from "@/utils/admin/encryption";

// prisma data
import { getOwnerByCid } from "@/data/consultant";
import { getOrderForSessionPage } from "@/data/sessions";

// meta data seo
export const metadata: Metadata = {
  title: "شاورني - حجز الجلسة القادمة",
  description:
    "احجز جلستك القادمة بسهولة مع مستشارك عبر منصة شاورني. اختر الوقت المناسب لك من جدول الجلسات المتاحة.",
};

// props
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    session?: string;
  }>;
};

// the order of a link, or null (a link that doesn't decrypt to an order)
const orderOfLink = async (id: string) => {
  try {
    const oid = dencryptionDigitsToUrl(id);
    return oid ? await getOrderForSessionPage(oid) : null;
  } catch {
    return null;
  }
};

// default
export default async function Page({ params, searchParams }: Props) {
  // id
  const { id } = await params;

  // url params
  const { session } = await searchParams;

  // get order
  const order = await orderOfLink(id);

  // the page's state: a message for every link but the next session to pick
  const state = sessionPageState(order, session);

  // the link of the next session to book
  const nextLink = (next: number) => `/sessions/${id}?session=${next}`;

  if (!order || state.kind === "invalid") return <SessionLinkNotice kind="invalid" />;

  if (state.kind === "complete")
    return <SessionLinkNotice kind="complete" sessionCount={state.sessionCount} />;

  if (state.kind === "booked")
    return (
      <SessionLinkNotice
        kind="booked"
        session={state.session}
        label={meetingLabel(state.meeting.date, state.meeting.time)}
        next={state.next}
        nextLink={state.next ? nextLink(state.next) : null}
      />
    );

  if (state.kind === "skipped")
    return (
      <SessionLinkNotice
        kind="skipped"
        session={state.session}
        next={state.next}
        nextLink={nextLink(state.next)}
      />
    );

  // get consultant
  const consultant = await getOwnerByCid(order.consultantId);

  // validate
  if (!consultant) return <SessionLinkNotice kind="invalid" />;

  // only what the client component renders: no cost or payment method (the sessions are prepaid),
  // no consultant phone or user id
  const program = order.program ? { title: order.program.title } : null;
  const picked = {
    oid: order.oid,
    sessionCount: order.sessionCount,
    consultantId: order.consultantId,
    consultant: { name: order.consultant.name },
  };

  // return
  return (
    <SessionPick
      order={picked}
      program={program}
      session={state.session}
      remaining={state.remaining}
    />
  );
}
