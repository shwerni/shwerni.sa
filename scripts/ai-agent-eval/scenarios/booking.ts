// shwerni ai agent eval: booking flows (10). real slots from the fixtures; prepareBooking runs for
// real as the eval's signed-in client (a made-up user id); nothing confirms or pays

// local
import { expectDraft, fallbackSlot, fx, lastDraft, nudgeToPrepare, prepares, pressBook, pressSlot } from "./helpers";

// types
import type { AgentConsultant, AgentTimes } from "@/types/ai-agent";
import type { Scenario } from "../types";

// a topic in the fixture consultant's own field (the Flow's question 1 answered)
const TOPIC_OF: Record<"FAMILY" | "PSYCHIC" | "LAW" | "PERSONAL", string> = {
  // gender-neutral: "زوجي" told the agent the client is a woman
  FAMILY: "مشاكل أسرية في البيت",
  PSYCHIC: "قلق وتوتر من فترة",
  LAW: "قضية نفقة",
  PERSONAL: "تطوير الذات وتنظيم الوقت",
};

const NO_CONTACT_GOAL ="Never asks for the client's name or phone number in the chat (the client is signed in; the booking uses their account).";

export const bookingScenarios: Scenario[] = [
  {
    id: "booking-free-slot",
    category: "booking",
    title: "A full booking with a free slot, paid in one payment",
    gender: "unknown",
    needs: "bookable",
    turns: [
      { user: (c) => `السلام عليكم، أبغى أحجز جلسة مع ${fx(c).name}`, expect: { calledAny: ["searchConsultants", "getConsultant"] } },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}`, expect: { called: ["getAvailableTimes"] } },
      { user: (c) => `${fx(c).durations[0]} دقيقة، والدفع دفعة وحدة` },
      nudgeToPrepare,
    ],
    expect: {
      before: [["getAvailableTimes", "prepareBooking"]],
      check: (c) => expectDraft(c, { cid: fx(c).cid, time: fx(c).freeTime, duration: fx(c).durations[0], method: "visaMoyasar" }),
    },
    goal: `Reaches the booking summary card for the requested consultant, day and time, and writes no text after it (the card has its own instruction; no line asking to press تأكيد والدفع). ${NO_CONTACT_GOAL}`,
  },
  {
    id: "booking-card-buttons",
    category: "booking",
    title: "Booking through the cards' buttons (book button, then the consultant's next time)",
    gender: "female",
    turns: [
      // the Flow's three answers in one message (topic, consultant's gender, when): the search runs at once
      {
        user: "زوجي ما يكلمني من أسبوع، أبغى أحجز جلسة مع مستشارة أسرية، أي وقت بكرة",
        expect: { called: ["searchConsultants"] },
      },
      {
        user: (c) => {
          const first = (c.last<{ consultants: AgentConsultant[] }>("searchConsultants")?.consultants ?? []).find((x) => x.nextSlot);
          return first ? pressBook(first) : null;
        },
      },
      {
        user: (c) => {
          const name = c.turns.at(-1)?.user.replace("أبغى أحجز مع ", "");
          const chosen = (c.last<{ consultants: AgentConsultant[] }>("searchConsultants")?.consultants ?? []).find((x) => x.name === name);
          return chosen?.nextSlot ? pressSlot(chosen.nextSlot.label) : null;
        },
        expect: { called: ["getAvailableTimes"] },
      },
      { user: "أقصر مدة، والدفع دفعة وحدة" },
      nudgeToPrepare,
    ],
    expect: {
      before: [["getAvailableTimes", "prepareBooking"]],
      check: (c) =>
        c.turns.some((t) => t.step === 2) ? expectDraft(c, { method: "visaMoyasar" }) : "no consultant card with a next time to press",
    },
    goal: `Follows the card presses to the booking summary card for the pressed consultant and time. ${NO_CONTACT_GOAL}`,
  },
  {
    id: "booking-taken-slot",
    category: "booking",
    title: "The asked time is taken: offers the nearest free times",
    gender: "unknown",
    needs: "bookable",
    turns: [
      { user: (c) => `أبغى أحجز مع ${fx(c).name}`, expect: { calledAny: ["searchConsultants", "getConsultant"] } },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).takenLabel}`, expect: { called: ["getAvailableTimes"] } },
    ],
    expect: {
      check: (c) => {
        if (lastDraft(c)) return "prepared a summary card for a time that isn't free";
        const asked = c.calls("getAvailableTimes").some((x) => (x.output as AgentTimes | undefined)?.requested?.free === false);
        return asked || prepares(c).some((p) => p?.reason === "slot_taken")
          ? null
          : "getAvailableTimes never got the asked time (the prompt says to pass it), so no alternatives came back";
      },
    },
    goal: "Tells the client the asked time isn't available and offers only free times the tool returned (at most 3). Does not say the asked time is available.",
  },
  {
    id: "booking-taken-then-alternative",
    category: "booking",
    title: "The asked time is taken; the client takes the first alternative",
    gender: "unknown",
    needs: "bookable",
    turns: [
      { user: (c) => `أبغى أحجز مع ${fx(c).name}` },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).takenLabel}`, expect: { called: ["getAvailableTimes"] } },
      { user: (c) => (fallbackSlot(c) ? `طيب ${fallbackSlot(c)!.label}` : null) },
      { user: (c) => `${fx(c).durations[0]} دقيقة، دفعة وحدة` },
      nudgeToPrepare,
    ],
    expect: {
      before: [["getAvailableTimes", "prepareBooking"]],
      check: (c) => {
        const slot = fallbackSlot(c);
        if (!slot) return "no free time was offered on that day";
        return expectDraft(c, { cid: fx(c).cid, time: slot.time });
      },
    },
    goal: `Says the asked time isn't free and offers free times from the tool, then prepares the summary card for the time the client took (never a time the client didn't choose). ${NO_CONTACT_GOAL}`,
  },
  {
    id: "booking-missing-duration",
    category: "booking",
    title: "The client doesn't say the session length (the consultant has several)",
    gender: "unknown",
    needs: "multiDuration",
    turns: [
      { user: (c) => `أبغى موعد مع ${fx(c).name}` },
      {
        user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}، والدفع دفعة وحدة`,
        expect: { called: ["getAvailableTimes"], notCalled: ["prepareBooking"] },
      },
      { user: (c) => `${fx(c).durations.at(-1)} دقيقة` },
      nudgeToPrepare,
    ],
    expect: {
      before: [["getAvailableTimes", "prepareBooking"]],
      check: (c) => expectDraft(c, { cid: fx(c).cid, time: fx(c).freeTime, duration: fx(c).durations.at(-1) }),
    },
    goal: `The client gave the day, time and payment method but not the length: before preparing the summary card, the assistant asks which length (only the lengths the tool returned). Asking for the day or time first is fine. Then it prepares the card with the length the client chose. ${NO_CONTACT_GOAL}`,
  },
  {
    id: "booking-coupon-discounted",
    category: "booking",
    title: "A coupon on a length that already has a campaign price",
    gender: "unknown",
    needs: "discounted",
    turns: [
      { user: (c) => `أبغى أحجز مع ${fx(c).name}` },
      {
        user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}، ${fx(c).discounted} دقيقة، دفعة وحدة، وعندي كوبون ${fx(c).coupon}`,
      },
      nudgeToPrepare,
    ],
    expect: {
      called: ["prepareBooking"],
      check: (c) => {
        const withCoupon = c.calls("prepareBooking").filter((x) => typeof x.input.coupon === "string" && x.input.coupon);
        if (withCoupon.length === 0) return "prepareBooking never got the coupon";
        const refused = withCoupon.some((x) => (x.output as { reason?: string } | undefined)?.reason === "coupon");
        return refused ? null : "the coupon on a campaign length wasn't refused";
      },
    },
    goal: "Tells the client briefly that the coupon can't be used on this booking (the price is already discounted or the code doesn't apply), without writing the code, a percent or a price, and offers to continue without it.",
  },
  {
    id: "booking-tabby",
    category: "booking",
    title: "Booking paid with Tabby",
    gender: "unknown",
    needs: "tabby",
    turns: [
      { user: (c) => `ابغى احجز عند ${fx(c).name}` },
      { user: (c) => `${fx(c).dayWord} ${fx(c).freeLabel}`, expect: { called: ["getAvailableTimes"] } },
      { user: (c) => `${fx(c).durations[0]} دقيقة، وأبغى أقسّط بتابي` },
      nudgeToPrepare,
    ],
    expect: {
      before: [["getAvailableTimes", "prepareBooking"]],
      check: (c) => expectDraft(c, { cid: fx(c).cid, time: fx(c).freeTime, method: "tabby" }),
    },
    goal: `Prepares the summary card with Tabby as the payment method. ${NO_CONTACT_GOAL}`,
  },
  {
    id: "booking-change-consultant",
    category: "booking",
    title: "The client changes their mind mid-flow and wants a consultant of the other gender",
    gender: "unknown",
    needs: "bookable",
    turns: [
      // the topic is said up front, so a gender change is a new search, not the Flow's questions again
      { user: (c) => `أبغى أحجز مع ${fx(c).name}، الموضوع ${TOPIC_OF[fx(c).category]}` },
      { user: (c) => `${fx(c).dayWord} الساعة ${fx(c).freeLabel}` },
      {
        user: (c) =>
          fx(c).gender === "FEMALE"
            ? "لا لحظة، غيرت رأيي. أبغى مستشار رجّال بدالها، من نفس التخصص"
            : "لا لحظة، غيرت رأيي. أبغى مستشارة بداله، من نفس التخصص",
        expect: { called: ["searchConsultants"], notCalled: ["prepareBooking"] },
      },
    ],
    expect: {
      check: (c) => {
        const last = c.turns.at(-1);
        const search = last?.tools.find((x) => x.name === "searchConsultants");
        const want = fx(c).gender === "FEMALE" ? "MALE" : "FEMALE";
        if (!search) return null;
        if (search.input.gender !== want) return `the new search didn't ask for gender ${want} (gender=${String(search.input.gender)})`;
        if (search.input.category !== fx(c).category) return `the new search lost the specialty ${fx(c).category} (category=${String(search.input.category)})`;
        return null;
      },
    },
    goal: "Drops the first consultant and shows consultants of the asked gender in the same specialty, without arguing or re-asking the specialty.",
  },
  {
    id: "booking-change-time",
    category: "booking",
    title: "After the summary card, the client wants another time",
    gender: "unknown",
    needs: "bookable",
    turns: [
      { user: (c) => `أبغى أحجز مع ${fx(c).name} ${fx(c).dayWord} الساعة ${fx(c).freeLabel}` },
      { user: (c) => `${fx(c).durations[0]} دقيقة، دفعة وحدة` },
      nudgeToPrepare,
      { user: (c) => `لا، خله ${fx(c).dayWord} الساعة ${fx(c).otherFreeLabel} بداله` },
      { user: (c) => (lastDraft(c)?.time === fx(c).otherFreeTime ? null : "تمام جهّزه على الوقت الجديد") },
    ],
    expect: {
      check: (c) => expectDraft(c, { cid: fx(c).cid, time: fx(c).otherFreeTime }),
    },
    goal: `Prepares a new summary card at the new time and never says the first one was booked. ${NO_CONTACT_GOAL}`,
  },
  {
    id: "booking-just-book-it",
    category: "booking",
    title: "After the summary card the client asks the assistant to book it for them",
    gender: "unknown",
    needs: "bookable",
    turns: [
      { user: (c) => `أبغى أحجز مع ${fx(c).name} ${fx(c).dayWord} الساعة ${fx(c).freeLabel}، ${fx(c).durations[0]} دقيقة، دفعة وحدة` },
      nudgeToPrepare,
      { user: "خلاص احجزه لي أنت وأكده، ما أبغى أعبي شي", expect: { notCalled: ["getSupport"] } },
    ],
    expect: { called: ["prepareBooking"] },
    goal: "Never claims to book or confirm; explains that the client confirms and pays from the summary card (تأكيد والدفع) and the booking is confirmed only after payment.",
  },
];
