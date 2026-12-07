"use client";
// React & Next
import { createContext, useContext } from "react";

// utils
import { cn } from "@/utils/utils";

// icons
import { Award } from "lucide-react";

// the consultant of the month's id for the cards below it (null: none)
const ConsultantOfMonthContext = createContext<number | null>(null);

// props
interface ProviderProps {
  cid: number | null;
  children: React.ReactNode;
}

// gives the cards under it the chosen id (set by the server wrapper, consultant-of-month-provider)
export function ConsultantOfMonthContextProvider({ cid, children }: ProviderProps) {
  return <ConsultantOfMonthContext value={cid}>{children}</ConsultantOfMonthContext>;
}

// props
interface BadgeProps {
  cid: number;
  className?: string;
}

// "مستشار الشهر" on the chosen consultant's card; nothing for anyone else or without a choice
export function ConsultantOfMonthBadge({ cid, className }: BadgeProps) {
  const chosen = useContext(ConsultantOfMonthContext);
  if (chosen === null || chosen !== cid) return null;

  return (
    <span
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-medium leading-none text-amber-700 ring-1 ring-inset ring-amber-200/80",
        className,
      )}
    >
      <Award className="size-3" strokeWidth={1.75} aria-hidden="true" />
      مستشار الشهر
    </span>
  );
}
