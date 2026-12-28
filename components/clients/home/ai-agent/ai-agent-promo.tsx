// components
import Section from "@/components/clients/shared/section";
import { LinkButton } from "@/components/shared/link-button";
import { ChatPreviewOnView } from "@/components/clients/home/ai-agent/chat-preview-on-view";

// icons: plain server svgs (nothing to hydrate)
import { serverIcon } from "@/components/shared/server-icon";
import { __iconNode as sparklesNode } from "lucide-react/dist/esm/icons/sparkles.mjs";
import { __iconNode as userCheckNode } from "lucide-react/dist/esm/icons/user-round-check.mjs";
import { __iconNode as calendarClockNode } from "lucide-react/dist/esm/icons/calendar-clock.mjs";
import { __iconNode as creditCardNode } from "lucide-react/dist/esm/icons/credit-card.mjs";

const Sparkles = serverIcon("sparkles", sparklesNode);
const UserRoundCheck = serverIcon("user-round-check", userCheckNode);
const CalendarClock = serverIcon("calendar-clock", calendarClockNode);
const CreditCard = serverIcon("credit-card", creditCardNode);

// constants
import { AGENT_TITLE } from "@/constants/ai-agent/copy";

const POINTS = [
  { label: "يرشّح لك المستشار المناسب", Icon: UserRoundCheck },
  { label: "يشيّك على المواعيد المتاحة", Icon: CalendarClock },
  { label: "يجهّز الحجز والدفع في دقيقة", Icon: CreditCard },
];

// the home page's ai assistant section (rendered only when AI_AGENT_PUBLIC): server markup, and the
// chat preview loads once it scrolls into view
export const AiAgentPromo = () => {
  return (
    <Section className="max-w-5xl mx-auto">
      <div className="mx-5 grid items-center gap-8 overflow-hidden rounded-3xl border border-theme/15 bg-linear-to-bl from-theme-50 to-white p-6 sm:p-10 md:grid-cols-2">
        {/* text */}
        <div className="space-y-5 text-right">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-theme px-3 py-1 text-xs font-semibold text-white">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            جديد
          </span>
          <h2 className="text-2xl font-bold text-gray-900 sm:text-3xl">{AGENT_TITLE}</h2>
          <p className="leading-7 text-gray-600">
            قل له وش تحتاج، ويرشّح لك المستشار المناسب ويجهّز لك الحجز
          </p>

          {/* points */}
          <ul className="space-y-3">
            {POINTS.map(({ label, Icon }) => (
              <li key={label} className="flex items-center gap-3 text-sm font-medium text-gray-800">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-theme shadow-sm ring-1 ring-theme/10">
                  <Icon className="h-5 w-5" strokeWidth={1.5} />
                </span>
                {label}
              </li>
            ))}
          </ul>

          {/* link */}
          <LinkButton href="/shwerni-ai-agent" variant="primary" className="px-8">
            جرّب المساعد
          </LinkButton>
        </div>

        {/* chat preview */}
        <ChatPreviewOnView />
      </div>
    </Section>
  );
};
