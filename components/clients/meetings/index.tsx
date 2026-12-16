// components
import Section from "../shared/section";
import OrderTable from "../shared/order-table";
import OrderTitle from "../shared/order-title";
import { Button } from "@/components/ui/button";
import Error404 from "@/components/shared/error-404";
import { Card, CardContent } from "@/components/ui/card";
import CopyButton from "@/components/shared/copy-button";

// prisma data
import { getMeetingForPage, participantAttendance } from "@/data/meetings";

// handlers
import type { MeetingViewer } from "@/handlers/meetings/meeting-access";

// utils
import { attendanceTime, meetingFullLabel, meetingTime, timeLabel } from "@/utils/date";

// types
import type { OrderPaymentShown } from "@/data/order/payment-view";

// prisma types
import { UserRole } from "@/lib/generated/prisma/client";

// icons
import {
  Ban,
  Check,
  CircleAlert,
  Video,
  Users,
  CalendarCheck,
  UserCheck,
  ExternalLink,
} from "lucide-react";

// the page's meeting, its order's payment being what the viewer may see (orderPaymentForViewer:
// null on a gift order for anyone but its payer)
type PageMeeting = NonNullable<Awaited<ReturnType<typeof getMeetingForPage>>>;
type ShownOrder = Omit<PageMeeting["orders"], "payment"> & {
  payment: OrderPaymentShown | null;
};

// props
interface Props {
  mid: string;
  date: string;
  time: string;
  // the participants carry no tokens (getMeetingForPage)
  meeting: Omit<PageMeeting, "orders"> & { orders: ShownOrder };
  order: ShownOrder;
  // who opens the page, with their own token only (meetingViewer)
  viewer: MeetingViewer;
}

export default async function Meetings({
  mid,
  time,
  date,
  order,
  meeting,
  viewer,
}: Props) {
  // the viewer's own token, never anyone else's
  const participant = viewer.participant;

  // url (the fallback carries the client's own token only, never the consultant's)
  const url =
    meeting.rooms?.url ||
    (viewer.side === "client" ? `/rooms/${mid}?participant=${participant}` : `/rooms/${mid}`);

  // meetings status
  const mStatus = meetingTime(time, date, meeting.time, meeting.date);

  // attendance time begain
  const attendance = attendanceTime(time, date, meeting.time, meeting.date);

  // participant attendance
  if (attendance && participant) await participantAttendance(mid, participant);

  // validet
  if (!meeting) return <Error404 />;

  // label
  const label = meetingFullLabel(meeting.date, meeting.time);

  // participants
  const participants = meeting.participants;

  // participant role
  const role = viewer.role;

  // return
  return (
    <Section className="space-y-10">
      {/* meeting title */}
      <div>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-2">
            <Video className="w-6 h-6 text-theme" />
            <h3 className="sm:text-2xl text-xl font-bold text-theme">اجتماع</h3>
          </div>
          <div className="h-0.5 sm:w-24 w-16 mt-1.5 bg-theme rounded-full" />
        </div>

        {/* meeting owner & user */}
        <OrderTitle client={order.name} consultant={order.consultant.name} />

        {/* order table */}
        <div className="my-4">
          <OrderTable order={meeting} />
        </div>
      </div>

      {/* meetings status */}
      <div className="space-y-4">
        {/* welcome participant */}
        <p className="text-center text-sm text-gray-700 font-medium">
          مرحبا بك ,{role === UserRole.USER && order.name}
          {role === UserRole.OWNER && "مستشار " + order.consultant.name}
        </p>

        {/* meeting status card */}
        <Card className="w-10/12 max-w-xs mx-auto">
          <CardContent className="pt-4 pb-4 space-y-3">
            <div className="flex items-center justify-center gap-1.5">
              <CalendarCheck className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold text-primary">
                حالة الإجتماع
              </h3>
            </div>

            {/* on time */}
            {mStatus === true && (
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center">
                  <Check className="text-green-500 w-8 h-8" />
                </div>
                <h3 className="text-sm font-medium text-foreground">
                  لقد حضرت في الموعد
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  اضغط علي التحويل التلقائي او انسخ رابط غرفة الإجتماع المباشر
                </p>
              </div>
            )}

            {/* late */}
            {mStatus === false && (
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center">
                  <Ban className="text-red-500 w-8 h-8" />
                </div>
                <h3 className="text-sm font-medium text-foreground">
                  انتهى موعد الإجتماع
                </h3>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            )}

            {/* early */}
            {mStatus === null && (
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="w-14 h-14 rounded-full bg-gray-50 flex items-center justify-center">
                  <CircleAlert className="text-amber-500 w-8 h-8" />
                </div>
                <h3 className="text-sm font-medium text-foreground">
                  لم يبدأ الإجتماع
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  الإجتماع سيبدأ تلقائيا قبل الموعد بخمس دقائق
                </p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            )}

            {/* session */}
            {order.sessionCount > 1 && (
              <p className="text-gray-500 text-xs font-medium text-center">
                جلسة رقم {meeting.session}
              </p>
            )}
          </CardContent>
        </Card>

        {/* room URL - only shown on time */}
        {url && mStatus === true && (
          <div className="grid grid-cols-2 gap-3 max-w-xs mx-auto">
            <div className="flex flex-col items-center gap-1.5">
              <a href={url} target="_blank" rel="noopener noreferrer">
                <Button variant="primary" className="gap-2">
                  <ExternalLink />
                  الأنتقال الي الإجتماع
                </Button>
              </a>
              <p className="text-[10px] text-muted-foreground text-center">
                التحويل التلقائي للإجتماع
              </p>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <CopyButton value={url} label="نسخ رابط الأجتماع" />
              <p className="text-[10px] text-muted-foreground text-center">
                نسخ الرابط المباشر لغرفة الإجتماع
              </p>
            </div>
          </div>
        )}
        {/* whatsapp warning */}
        <div className="flex flex-col items-start gap-2 text-amber-600 text-sm mt-4 w-10/12 max-w-sm mx-auto p-3 border border-amber-200 rounded-md bg-amber-50">
          <div className="flex items-center gap-2">
            <CircleAlert className="w-4 h-4" />
            <span className="text-sm font-semibold">
              يفضل فتح الرابط في المتصفح الخارجي
            </span>
          </div>
          <ol className="list-decimal list-inside text-xs mt-1 space-y-1">
            <li className="text-xs font-medium">
              اختر
              <span className="font-bold">
                {" نسخ الرابط المباشر لغرفة الإجتماع"}
              </span>
            </li>

            <li className="text-xs font-medium">
              افتح متصفح الإنترنت الأساسي في هاتفك (متصفح خارج واتساب).
            </li>
            <li className="text-xs font-medium">
              الصق الرابط في شريط العنوان واضغط للانتقال إلى الاجتماع.
            </li>
          </ol>
          <div className="w-full mt-2 pt-3 border-t border-amber-200/60">
            <p className="text-xs font-bold text-amber-800 mb-2">
              أمثلة على المتصفح الخارجي:
            </p>
            <div className="flex flex-col gap-2 text-[11px] font-medium text-amber-800">
              <span className="bg-amber-100/50 px-2 py-1.5 rounded-md border border-amber-200 flex items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://api.iconify.design/logos:safari.svg"
                  alt="Safari"
                  className="w-5 h-5"
                />{" "}
                Safari (سفاري)
              </span>
              <span className="bg-amber-100/50 px-2 py-1.5 rounded-md border border-amber-200 flex items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://api.iconify.design/logos:chrome.svg"
                  alt="Chrome"
                  className="w-5 h-5"
                />{" "}
                Google Chrome (جوجل كروم)
              </span>
              <span className="bg-amber-100/50 px-2 py-1.5 rounded-md border border-amber-200 flex items-center gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://api.iconify.design/flat-color-icons:globe.svg"
                  alt="Internet"
                  className="w-5 h-5"
                />{" "}
                Samsung Internet (سامسونج إنترنت)
              </span>
            </div>
          </div>
        </div>

        {/* attendance */}
        {participants.some(
          (p) => p.attended || (p.role === role && mStatus),
        ) && (
          <div className="w-10/12 max-w-md mx-auto pt-4">
            <div className="flex items-center gap-1.5 mb-3">
              <Users className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-semibold text-primary">الحضور</h3>
            </div>

            <ul className="space-y-2">
              {participants
                .filter(
                  (p) => p.attended || (p.role === role && mStatus),
                )
                .map((p) => (
                  <li
                    key={p.id}
                    className="flex items-start gap-2 text-xs bg-accent/50 rounded-md p-2.5"
                  >
                    <UserCheck className="w-4 h-4 text-primary mt-0.5 shrink-0" />

                    <span>
                      {p.attended && p.time ? (
                        <>
                          {p.role === UserRole.OWNER
                            ? `لقد حضر المستشار ${order.consultant.name} في تمام الساعة `
                            : `لقد حضر العميل ${order.name} في تمام الساعة `}
                          <span className="font-semibold">
                            {timeLabel(p.time)}
                          </span>
                        </>
                      ) : (
                        <span>تم تسجيل حضورك</span>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}
