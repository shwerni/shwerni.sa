"use client";

// React & Next
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// components
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import PhoneInput from "@/components/shared/phone-input";
import { LinkButton } from "@/components/shared/link-button";
import { TamaninaAvatar } from "@/components/clients/initiative/tamanina/parts";

// hooks
import { useAction } from "@/hooks/use-action";
import {
  useDevOffsetCookie,
  useTamaninaClock,
} from "@/components/clients/initiative/tamanina/use-tamanina-clock";

// actions
import { bookTamanina, getTamaninaSlots } from "@/actions/tamanina";

// constants
import {
  TAMANINA,
  findInitiativeSlot,
  isInitiativeOpen,
  isSlotAhead,
  slotLabel,
  tamaninaPageState,
  tamaninaView,
} from "@/constants/initiative/tamanina";

// utils
import { cn } from "@/utils/utils";
import { baseActionErrors } from "@/utils/action-errors";

// icons
import {
  CalendarCheck,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  MessageCircle,
} from "lucide-react";

// types
import type { TamaninaAvailability } from "@/data/initiative/tamanina";

// the initiative «طمأنينة»'s booking, on one page: consultant > time > name + phone > confirm >
// success in place. the server checks everything again (actions/tamanina.ts). temporary

export type TamaninaBookingConsultant = {
  cid: number;
  name: string;
  image: string | null;
  subtitle: string;
};

type Props = {
  consultants: TamaninaBookingConsultant[];
  availability: TamaninaAvailability;
  // the server's now when the page rendered (ms), the development preview offset included
  serverNow: number;
  // the development preview offset (ms), 0 in production
  devOffset: number;
  // development only (?tamanina_full=1): every slot shows taken and the real ones are never read
  previewFull?: boolean;
};

const ERRORS = {
  closed: "انتهت المبادرة",
  invalid_consultant: "هذا المستشار غير متاح في المبادرة",
  invalid_slot: "هذا الموعد غير متاح، اختر موعدًا آخر",
  past_slot: "فات وقت هذا الموعد، اختر موعدًا آخر",
  slot_taken: "تم حجز هذا الموعد للتو، اختر موعدًا آخر",
  phone_used: "هذا الرقم حجز جلسته المجانية بالفعل",
  invalid_phone: "رقم الجوال غير صحيح",
};

// keyboard focus, visible on every chip, card and button
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-theme/40 focus-visible:ring-offset-2";

// a slow fade and slide, none when motion is reduced
const ENTER = "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300";

// a light fade only, for the state cards
const FADE = "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500";

// the full and ended states' texts (the same card)
const END_STATES = {
  full: {
    title: "اكتملت جميع المواعيد",
    text: "شكرًا لثقتكم وإقبالكم على مبادرة طمأنينة. ترقّبوا مبادراتنا القادمة، ونتمنى لكم التوفيق والنجاح.",
  },
  ended: {
    title: "انتهت مبادرة طمأنينة",
    text: "شكرًا لكل من شاركنا. ترقّبوا مبادراتنا القادمة، ونتمنى لكم التوفيق والنجاح.",
  },
} as const;

// hh:mm:ss until an instant (00:00:00 once it has passed)
function timeLeft(until: Date, now: Date): string {
  const left = Math.max(0, Math.floor((until.getTime() - now.getTime()) / 1000));
  const hh = String(Math.floor(left / 3600)).padStart(2, "0");
  const mm = String(Math.floor((left % 3600) / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function TamaninaBooking({
  consultants,
  availability,
  serverNow,
  devOffset,
  previewFull = false,
}: Props) {
  useDevOffsetCookie(devOffset);
  const clock = useTamaninaClock(30_000, serverNow);

  const [slots, setSlots] = useState(availability);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [cid, setCid] = useState<number | null>(null);
  const [pickedTime, setTime] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; phone?: string }>({});
  const [booked, setBooked] = useState<{ cid: number; time: string } | null>(null);

  // the server's render time until the clock mounts, so the first paint is already the right state
  const now = useMemo(() => clock ?? new Date(serverNow), [clock, serverNow]);

  // the state, on the clock and the slots: it moves at 16:00 and 22:00 without a refresh. a
  // booking just made wins over it (view "success")
  const state = tamaninaPageState(now, slots);
  const view = tamaninaView(state, booked !== null);

  // the slots again from the server (a failed read keeps the last ones). the skeleton only when
  // asked (a consultant switch, a slot just taken); the minute's refresh is silent. the full
  // preview never reads them
  const refresh = useCallback(
    async (skeleton = true): Promise<boolean> => {
      if (previewFull) return true;
      if (skeleton) setLoadingSlots(true);
      try {
        const result = await getTamaninaSlots({});
        if (result.ok) setSlots(result.data);
        return result.ok;
      } catch {
        // keep the last slots
        return false;
      } finally {
        setLoadingSlots(false);
      }
    },
    [previewFull],
  );

  // at 16:00 on an open page: the page had no slots yet (none are read before the opening), so
  // they are read now, with a skeleton meanwhile (never the full state). a server a second behind
  // says "closed": asked again a few times
  const opened = isInitiativeOpen(now);
  const waiting = opened && slots.length === 0;
  const [readFailed, setReadFailed] = useState(false);
  const firstRead = useRef(false);
  useEffect(() => {
    if (!waiting || firstRead.current) return;
    firstRead.current = true;
    let tries = 0;
    let id: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      if (await refresh(false)) return;
      if (++tries >= 5) return setReadFailed(true);
      id = setTimeout(read, 2_000);
    };
    void read();
    return () => clearTimeout(id);
  }, [waiting, refresh]);

  // fresh slots every minute while booking (a full page shows booking again on the next load)
  useEffect(() => {
    if (booked || state !== "open") return;
    const id = setInterval(() => void refresh(false), 60_000);
    return () => clearInterval(id);
  }, [booked, state, refresh]);

  const { execute, isPending } = useAction(bookTamanina, {
    errors: ERRORS,
    onSuccess: (data) => {
      setError(null);
      setBooked({ cid: data.cid, time: data.time });
    },
    onError: (code) => {
      const messages: Record<string, string> = { ...baseActionErrors, ...ERRORS };
      setError(messages[code] ?? baseActionErrors.server_error);
      if (code === "slot_taken" || code === "past_slot" || code === "invalid_slot") {
        setTime(null);
        void refresh();
      }
    },
  });

  // a slot is open while the server had it free and it is still ahead by the lead time
  const isOpenSlot = useCallback(
    (state: { time: string; available: boolean }) => {
      const slot = findInitiativeSlot(state.time);
      return !!slot && state.available && isSlotAhead(slot, now);
    },
    [now],
  );

  const remaining = useMemo(
    () => new Map(slots.map((c) => [c.cid, c.slots.filter(isOpenSlot).length])),
    [slots, isOpenSlot],
  );

  const selectedSlots = useMemo(
    () => slots.find((c) => c.cid === cid)?.slots ?? [],
    [slots, cid],
  );

  // the chosen time, only while it is still open (one that went by or was taken drops)
  const time = useMemo(() => {
    const state = selectedSlots.find((s) => s.time === pickedTime);
    return state && isOpenSlot(state) ? state.time : null;
  }, [selectedSlots, pickedTime, isOpenSlot]);

  const chooseConsultant = (next: number) => {
    if (next === cid) return;
    setCid(next);
    setTime(null);
    setError(null);
    void refresh();
  };

  const confirm = () => {
    const errors: { name?: string; phone?: string } = {};
    const trimmed = name.trim();
    if (trimmed.length < 3) errors.name = "الاسم يجب أن يتكون من 3 أحرف على الأقل";
    else if (trimmed.length > 15) errors.name = "15 حرف كحد أقصى";
    if (!phone) errors.phone = "رقم الجوال مطلوب";
    setFieldErrors(errors);
    if (errors.name || errors.phone || !cid || !time) return;
    setError(null);
    execute({ cid, time, name: trimmed, phone });
  };

  // the booking part's heading (not on the full and ended cards, which have their own title)
  const heading = <h2 className="text-lg font-bold text-gray-900">احجز جلستك المجانية</h2>;

  // a booking just made stays on screen whatever the clock or the slots do next (the last slot
  // taken, or 22:00 passing)
  if (view === "success" && booked) {
    const consultant = consultants.find((c) => c.cid === booked.cid);
    return (
      <>
        {heading}
        <div
          role="status"
          className={cn("flex flex-col items-center gap-3 rounded-3xl bg-theme-25 px-5 py-10 text-center", ENTER)}
        >
          <CircleCheck className="size-12 text-theme" strokeWidth={1.5} aria-hidden />
          <h3 className="text-lg font-bold text-gray-900">تم حجز جلستك المجانية</h3>
          <p className="text-sm text-gray-700">
            مع {consultant?.name} · الأربعاء {slotLabel(booked.time)}
          </p>
          <p className="inline-flex items-center gap-1.5 text-sm text-gray-600">
            <MessageCircle className="size-4 text-theme" strokeWidth={1.5} aria-hidden />
            أرسلنا لك تفاصيل الجلسة عبر واتساب
          </p>
        </div>
      </>
    );
  }

  // 1. before 16:00: both consultants (not selectable) and the opening card
  if (state === "soon") {
    return (
      <>
        {heading}
        <div className="space-y-6">
          <ul className="grid grid-cols-1 gap-3 xs:grid-cols-2">
            {consultants.map((c) => (
              <li
                key={c.cid}
                className="flex min-h-11 items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3 text-right"
              >
                <TamaninaAvatar name={c.name} image={c.image} className="size-12 ring-0" />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block truncate text-sm font-semibold text-gray-900">{c.name}</span>
                  <span className="block truncate text-xs text-gray-500">{c.subtitle}</span>
                </span>
              </li>
            ))}
          </ul>
          <OpeningCard serverNow={serverNow} />
        </div>
      </>
    );
  }

  // 3. and 4. every time taken, or after 22:00
  if (state === "full" && !waiting) return <EndCard state="full" />;
  if (state === "ended") return <EndCard state="ended" />;

  // 2. at 16:00: the slots are on their way
  if (waiting) {
    return (
      <>
        {heading}
        {readFailed ? (
          <p role="alert" className="rounded-2xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-600">
            تعذّر تحميل المواعيد، حدّث الصفحة للمحاولة مرة أخرى
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 xs:grid-cols-2" aria-busy>
            {consultants.map((c) => (
              <Skeleton key={c.cid} className="h-[74px] rounded-2xl" />
            ))}
          </div>
        )}
      </>
    );
  }

  // 2. booking
  return (
    <div className="space-y-8">
      {heading}
      {/* 1. the consultant */}
      <fieldset className="space-y-3">
        <legend className="mb-3 text-sm font-medium text-gray-800">اختر المستشار</legend>
        <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
          {consultants.map((c) => {
            const left = remaining.get(c.cid) ?? 0;
            const selected = c.cid === cid;
            return (
              <button
                key={c.cid}
                type="button"
                aria-pressed={selected}
                onClick={() => chooseConsultant(c.cid)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-2xl border p-3 text-right transition-colors",
                  selected
                    ? "border-theme/40 bg-theme-25"
                    : "border-gray-100 bg-white hover:border-theme/20",
                  FOCUS,
                )}
              >
                <TamaninaAvatar name={c.name} image={c.image} className="size-12 ring-0" />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block truncate text-sm font-semibold text-gray-900">{c.name}</span>
                  <span className="block truncate text-xs text-gray-500">{c.subtitle}</span>
                  <span
                    className={cn("block text-xs", left > 0 ? "text-theme-700" : "text-gray-400")}
                  >
                    {left > 0 ? `المواعيد المتاحة: ${left}` : "اكتملت المواعيد"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* 2. the time */}
      {cid !== null && (
        <fieldset className={cn("space-y-3", ENTER)}>
          <legend className="mb-3 text-sm font-medium text-gray-800">اختر الوقت</legend>
          {loadingSlots ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" aria-busy>
              {Array.from({ length: selectedSlots.length || 11 }, (_, i) => (
                <Skeleton key={i} className="h-11 rounded-xl" />
              ))}
            </div>
          ) : (remaining.get(cid) ?? 0) === 0 ? (
            <p className="rounded-2xl bg-gray-50 px-4 py-6 text-center text-sm text-gray-500">
              اكتملت المواعيد
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {selectedSlots.map((s) => {
                const open = isOpenSlot(s);
                const selected = s.time === time;
                return (
                  <button
                    key={s.time}
                    type="button"
                    disabled={!open}
                    aria-pressed={selected}
                    onClick={() => {
                      setTime(s.time);
                      setError(null);
                    }}
                    className={cn(
                      "h-11 rounded-xl border text-sm tabular-nums transition-colors",
                      selected
                        ? "border-theme bg-theme text-white"
                        : open
                          ? "border-gray-100 bg-white text-gray-800 hover:border-theme/30"
                          : "cursor-not-allowed border-transparent bg-gray-50 text-gray-300 line-through",
                      FOCUS,
                    )}
                  >
                    {slotLabel(s.time)}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>
      )}

      {/* 3. name + phone and the confirm */}
      {cid !== null && time !== null && (
        <div className={cn("space-y-4", ENTER)}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="tamanina-name" className="text-sm text-gray-800">
                الاسم
              </label>
              <Input
                id="tamanina-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                aria-invalid={!!fieldErrors.name}
                className="h-11 bg-white"
              />
              {fieldErrors.name && <p className="text-xs text-red-600">{fieldErrors.name}</p>}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="tamanina-phone" className="text-sm text-gray-800">
                رقم الجوال (واتساب)
              </label>
              <div dir="ltr">
                <PhoneInput
                  id="tamanina-phone"
                  value={phone}
                  onChange={(v) => setPhone(v)}
                  aria-invalid={!!fieldErrors.phone}
                  placeholder="50000000"
                  className="bg-white [&_button]:h-11 [&_input]:h-11"
                />
              </div>
              {fieldErrors.phone && <p className="text-xs text-red-600">{fieldErrors.phone}</p>}
            </div>
          </div>

          {error && (
            <p role="alert" className="inline-flex items-center gap-1.5 text-sm text-red-600">
              <CircleAlert className="size-4" strokeWidth={1.5} aria-hidden />
              {error}
            </p>
          )}

          <Button
            type="button"
            variant="primary"
            onClick={confirm}
            loading={isPending}
            disabled={isPending}
            className={cn("h-11 w-full rounded-xl text-sm md:w-auto md:px-10", FOCUS)}
          >
            تأكيد الحجز المجاني
          </Button>
        </div>
      )}

      {/* 4. the rule */}
      <p className="text-xs text-gray-500">جلسة واحدة مجانية لكل رقم جوال</p>
    </div>
  );
}

// before 16:00, in place of the times and the form: when booking opens, with its countdown
function OpeningCard({ serverNow }: { serverNow: number }) {
  const now = useTamaninaClock(1_000, serverNow);
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center gap-3 rounded-3xl border border-theme/10 bg-theme-25 px-5 py-8 text-center",
        FADE,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-theme-50">
        <CalendarClock className="size-6 text-theme" strokeWidth={1.5} aria-hidden />
      </span>
      <p className="text-base font-semibold text-gray-900">يفتح الحجز اليوم الساعة 4:00 م</p>
      {/* nothing before the clock mounts (no server-to-browser mismatch) */}
      <p
        dir="ltr"
        className="min-h-7 text-xl font-semibold tabular-nums text-theme-700"
        aria-label="الوقت المتبقي على فتح الحجز"
      >
        {now ? timeLeft(TAMANINA.opensAt, now) : ""}
      </p>
      <p className="text-xs text-gray-500">المواعيد محدودة، جلسة واحدة مجانية لكل رقم جوال</p>
    </div>
  );
}

// every time taken (both consultants) or after 22:00: thanks, and the normal consultants page
function EndCard({ state }: { state: "full" | "ended" }) {
  const { title, text } = END_STATES[state];
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-center gap-4 rounded-3xl border border-theme/10 bg-theme-25 px-6 py-10 text-center sm:px-10",
        FADE,
      )}
    >
      <span className="flex size-14 items-center justify-center rounded-full bg-theme-50">
        <CalendarCheck className="size-7 text-theme" strokeWidth={1.5} aria-hidden />
      </span>
      <h2 className="text-lg font-bold text-gray-900">{title}</h2>
      <p className="max-w-md text-sm leading-7 text-gray-600">{text}</p>
      <LinkButton
        href="/consultants"
        variant="primary"
        className={cn("mt-2 h-11 w-full rounded-xl px-8 text-sm xs:w-auto", FOCUS)}
      >
        تصفّح المستشارين
      </LinkButton>
    </div>
  );
}

// the "تنتهي المبادرة خلال" countdown, quiet (hh:mm:ss, nothing before it mounts). only while
// booking is open: hidden before 16:00 and after 22:00
export function TamaninaCountdown({ serverNow }: { serverNow: number }) {
  const now = useTamaninaClock(1_000, serverNow);
  if (!now || !isInitiativeOpen(now)) return null;

  return (
    <p className="text-xs text-gray-500">
      تنتهي المبادرة خلال{" "}
      <span dir="ltr" className="font-medium tabular-nums text-gray-700">
        {timeLeft(TAMANINA.closesAt, now)}
      </span>
    </p>
  );
}
