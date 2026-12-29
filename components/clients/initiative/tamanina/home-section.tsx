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
import { TAMANINA, isInitiativeOpen } from "@/constants/initiative/tamanina";

// the home page's «طمأنينة» card, after the hero: nothing before it mounts (the prerendered shell
// stays as it is) and nothing outside the window; it appears and goes on time, without a refresh.
// temporary
export function TamaninaHomeSection() {
  const now = useTamaninaClock(30_000);
  if (!now || !isInitiativeOpen(now)) return null;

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
          <LinkButton
            href={TAMANINA.route}
            variant="primary"
            className="h-11 w-full rounded-xl px-6 text-sm focus-visible:ring-2 focus-visible:ring-theme/40 focus-visible:ring-offset-2 md:w-auto"
          >
            احجز جلستك المجانية
          </LinkButton>
        </div>
      </div>
    </Section>
  );
}
