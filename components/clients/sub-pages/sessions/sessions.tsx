"use client";
// React & Next
import React from "react";
import { useRouter } from "next/navigation";

// componenets
import { Button } from "@/components/ui/button";
import { toast } from "@/components/shared/toast";
import { Separator } from "@/components/ui/separator";
import PickDateTime from "../../shared/pick-date-time";

// utils
import { calendarDayToString } from "@/utils/date";

// prisma data
import { selectSession } from "@/actions/site";

// icons
import { Hash, Layers, UserCheck, CalendarClock } from "lucide-react";

// props: only the fields this screen reads, picked by the page (no cost or payment method: the
// sessions are prepaid). remaining: the sessions not booked yet, this one included
interface Props {
  session: number;
  remaining: number;
  order: {
    oid: number;
    sessionCount: number;
    consultantId: number;
    consultant: { name: string };
  };
  program: { title: string } | null;
}

const SessionPick = ({ order, program, session, remaining }: Props) => {
  // router
  const router = useRouter();

  // states
  const [loading, setLoading] = React.useState<boolean>(false);
  const [times, setTimes] = React.useState<
    Record<string, string[]> | undefined
  >({});
  const [time, setTime] = React.useState<string | undefined>(undefined);
  const [date, setDate] = React.useState<Date | undefined>(undefined);

  // one confirm at a time: a second click before the button disables does nothing (the server
  // refuses a second pick of the same session anyway: orderId + session is unique)
  const submitting = React.useRef(false);

  // on submit
  async function onSubmit() {
    if (submitting.current) return;
    submitting.current = true;

    // laoding
    setLoading(true);

    // booked: stays locked while the page moves to the meeting
    let booked = false;

    // confirm
    try {
      // confirm
      if (time && date) {
        try {
          // create meeting
          const meeting = await selectSession(
            order.oid,
            time,
            calendarDayToString(date),
          );

          // validate
          if (meeting.ok) {
            booked = true;

            // toast
            toast.success({ message: "تم تأكيد الاختيار بنجاح" });

            // redirect (the client's own participant token only)
            router.push(
              `/meetings/${meeting.mid}?session=${session}&participant=${meeting.participant}`,
            );
            // return
            return true;
          }

          // refused: the slot was just taken, or the pick isn't valid anymore
          toast.error({ message: meeting.message });
        } catch {
          // return
          return null;
        }
      }
    } catch {
      // toast
      toast.error({ message: "حدث خطأ ما" });
    } finally {
      // laoding
      setLoading(false);
      if (!booked) submitting.current = false;
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-2 my-5 space-y-8">
      {/* order data */}
      <div className="flex flex-col items-center justify-center gap-1.5">
        <h3 className="text-theme font-semibold text-lg">
          اختيار موعد الجلسة القادمة
        </h3>
        <p className="text-base font-medium">
          {program
            ? `برنامج ${program.title}`
            : `باكدج ${order.sessionCount} جلسات`}{" "}
          جلسة رقم <span className="text-theme">{session}</span>
        </p>
      </div>
      {/* prepaid */}
      <p className="max-w-3xl w-11/12 mx-auto p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 text-center text-base font-semibold">
        {program
          ? "هذي الجلسة مدفوعة من ضمن برنامجك، بس اختر الموعد وما راح تدفع شي."
          : "هذي الجلسة مدفوعة من ضمن باقتك، بس اختر الموعد وما راح تدفع شي."}
      </p>
      {/* the session */}
      <div className="max-w-3xl w-11/12 p-5 mx-auto border border-border/40 rounded-xl shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1">
          {[
            { title: "رقم الطلب", value: order.oid, icon: <Hash size={15} /> },
            { title: "اسم المستشار", value: order.consultant.name, icon: <UserCheck size={15} /> },
            {
              title: "الجلسة",
              value: `${session} من ${order.sessionCount}`,
              icon: <CalendarClock size={15} />,
            },
            { title: "الجلسات المتبقية", value: remaining, icon: <Layers size={15} /> },
          ].map((row) => (
            <div
              key={row.title}
              className="flex items-center gap-2.5 py-3 border-b border-border/30 last:border-b-0"
            >
              <span className="text-muted-foreground/50 shrink-0">{row.icon}</span>
              <span className="text-xs text-muted-foreground shrink-0">{row.title}</span>
              <span className="flex-1" />
              <span className="text-sm font-semibold text-foreground truncate">{row.value}</span>
            </div>
          ))}
        </div>
      </div>
      {/* seperator */}
      <Separator className="w-10/12 max-w-xl mx-auto" />
      {/* pick form */}
      <PickDateTime
        cid={order.consultantId}
        daysAhead={7}
        unavailable={[]}
        selectedDate={date}
        setSelectedDate={setDate}
        selectedTime={time}
        setSelectedTime={setTime}
        availableTimes={times}
        setAvailableTimes={setTimes}
      />
      {/* submit */}
      <div className="flex justify-center">
        <Button
          variant="primary"
          size="lg"
          loading={loading}
          onClick={onSubmit}
        >
          تأكيد موعد الجلسة
        </Button>
      </div>
    </div>
  );
};

export default SessionPick;
