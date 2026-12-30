"use client";

// components
import Section from "@/components/clients/shared/section";
import { LinkButton } from "@/components/shared/link-button";
import {
  TamaninaAvatars,
  TamaninaMeta,
  TamaninaPill,
} from "@/components/clients/initiative/tamanina/parts";

// hooks
import { useTamaninaClock } from "@/components/clients/initiative/tamanina/use-tamanina-clock";

// constants
import {
  TAMANINA,
  isInitiativeOpen,
  isInitiativeVisible,
} from "@/constants/initiative/tamanina";

// the home page's «طمأنينة» card, after the hero: nothing before it mounts (the prerendered shell
// stays as it is), shown from visibleFrom until the close; it appears, changes its button at the
// opening and goes on time, without a refresh. no database read: the clock only. temporary
export function TamaninaHomeSection() {
  const now = useTamaninaClock(30_000);
  if (!now || !isInitiativeVisible(now)) return null;

  // before 16:00 the page only introduces the initiative; booking opens at 16:00
  const open = isInitiativeOpen(now);

  return (
    <Section className="mx-auto max-w-5xl">
      <div className="mx-5 grid gap-6 rounded-3xl border border-theme/10 bg-theme-25 p-5 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500 sm:p-8 md:grid-cols-[1fr_auto] md:items-center md:gap-10">
        {/* text */}
        <div className="space-y-3 text-right">
          <TamaninaPill />
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-gray-900 sm:text-3xl">{TAMANINA.name}</h2>
            <p className="text-sm font-medium text-theme-700 sm:text-base">{TAMANINA.slogan}</p>
          </div>
          <p className="text-sm leading-7 text-gray-600">{TAMANINA.line}</p>
          <TamaninaMeta />
        </div>

        {/* consultants and the button */}
        <div className="flex flex-col gap-4 md:items-end">
          <TamaninaAvatars />
          <div className="flex flex-col gap-1.5 md:items-end">
            <LinkButton
              href={TAMANINA.route}
              variant="primary"
              className="h-11 w-full rounded-xl px-6 text-sm focus-visible:ring-2 focus-visible:ring-theme/40 focus-visible:ring-offset-2 md:w-auto"
            >
              {open ? "احجز جلستك المجانية" : "تعرّف على المبادرة"}
            </LinkButton>
            {!open && (
              <p className="text-center text-xs text-gray-500 md:text-right">
                يفتح الحجز الساعة 4:00 م
              </p>
            )}
          </div>
        </div>
      </div>
    </Section>
  );
}
