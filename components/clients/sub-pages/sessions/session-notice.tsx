// React & Next
import Link from "next/link";

// components
import { Button } from "@/components/ui/button";

// constants
import { SUPPORT_WHATSAPP } from "@/constants/ai-agent/copy";

// props: one per state of a next-session link that isn't the next session to pick
type Props =
  // a link that doesn't open a paid package / program order
  | { kind: "invalid" }
  // every session is booked
  | { kind: "complete"; sessionCount: number }
  // the link's session is booked: its date, and the next one when it can be booked now
  | { kind: "booked"; session: number; label: string; next: number | null; nextLink: string | null }
  // the link's session comes after the next one
  | { kind: "skipped"; session: number; next: number; nextLink: string };

// the message of a next-session link (/sessions/[id]) in place of a 404
export function SessionLinkNotice(props: Props) {
  const { title, text } = noticeText(props);

  // the button: the next session to book, or whatsapp support
  const action =
    props.kind === "invalid"
      ? { href: SUPPORT_WHATSAPP, label: "تواصل معنا على الواتساب", external: true }
      : (props.kind === "booked" || props.kind === "skipped") && props.next && props.nextLink
        ? { href: props.nextLink, label: `احجز الجلسة رقم ${props.next}`, external: false }
        : null;

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-2 my-5">
      <div className="max-w-xl w-11/12 mx-auto p-6 border border-border/40 rounded-xl shadow-sm flex flex-col items-center gap-3 text-center">
        <h3 className="text-theme font-semibold text-lg">{title}</h3>
        <p className="text-base font-medium text-muted-foreground">{text}</p>
        {action && (
          <Button asChild variant="primary" size="lg" className="mt-2">
            {action.external ? (
              <a href={action.href} target="_blank" rel="noopener noreferrer">
                {action.label}
              </a>
            ) : (
              <Link href={action.href}>{action.label}</Link>
            )}
          </Button>
        )}
      </div>
    </div>
  );
}

// the title and the line of each state
function noticeText(props: Props): { title: string; text: string } {
  switch (props.kind) {
    case "invalid":
      return {
        title: "ما قدرنا نفتح رابط الجلسة",
        text: "الرابط غير صحيح أو الطلب ما اندفع. تواصل معنا على الواتساب ونساعدك.",
      };
    case "complete":
      return {
        title: "كل جلساتك محجوزة",
        text: `حجزت كل جلسات طلبك (${props.sessionCount} من ${props.sessionCount})، وما باقي جلسات ثانية.`,
      };
    case "booked":
      return {
        title: `الجلسة رقم ${props.session} محجوزة من قبل`,
        text: `موعدها: ${props.label}`,
      };
    case "skipped":
      return {
        title: `ما تقدر تحجز الجلسة رقم ${props.session} الحين`,
        text: `الجلسة الجاية لك هي رقم ${props.next}، احجزها أول.`,
      };
  }
}
