// components
import CurrencyLabel from "@/components/clients/shared/currency-label";

// constants
import { SUMMARY_CARD } from "@/constants/ai-agent/consultant";

// types
import type { AgentConsultantSummary } from "@/types/ai-agent";

// props
interface Props {
  summary: AgentConsultantSummary;
}

type MonthStats = NonNullable<AgentConsultantSummary["performance"]>["current"];

// one number with its label
function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5 rounded-xl bg-slate-50 px-2.5 py-2">
      <p className="text-[11px] text-slate-500">{label}</p>
      <p className="text-sm font-semibold text-slate-800">{value}</p>
    </div>
  );
}

// a month's numbers as rows: label, this month, last month
const ROWS: { key: keyof Omit<MonthStats, "label">; label: string }[] = [
  { key: "paidBookings", label: SUMMARY_CARD.paidBookings },
  { key: "completedSessions", label: SUMMARY_CARD.completedSessions },
  { key: "averageRating", label: SUMMARY_CARD.averageRating },
  { key: "reviews", label: SUMMARY_CARD.reviews },
];

const cell = (value: number | null) => (value === null ? SUMMARY_CARD.noRating : value);

// the consultant's summary card (getConsultantSummary): numbers only, from the code. today: the
// day's sessions by state, the next one, and this month's dues (the dues page's calculation);
// performance: this month against last month. read-only
export function ConsultantSummary({ summary }: Props) {
  if (summary.note) return null;

  if (summary.today) {
    const t = summary.today;
    return (
      <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
        <h3 className="text-sm font-semibold text-slate-800">{SUMMARY_CARD.todayTitle(t.dayLabel)}</h3>

        {t.sessions === 0 ? (
          <p className="text-xs text-slate-500">{SUMMARY_CARD.noSessions}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Stat label={SUMMARY_CARD.sessions} value={t.sessions} />
              <Stat label={SUMMARY_CARD.upcoming} value={t.upcoming} />
              <Stat label={SUMMARY_CARD.completed} value={t.completed} />
              <Stat label={SUMMARY_CARD.missed} value={t.missed} />
            </div>
            {t.next && <p className="text-xs text-slate-700">{SUMMARY_CARD.next(t.next.timeLabel, t.next.clientFirstName)}</p>}
          </>
        )}

        <div className="space-y-1 border-t border-slate-100 pt-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">{SUMMARY_CARD.dues(t.dues.monthLabel)}</p>
            <CurrencyLabel amount={t.dues.share} tax={0} size="sm" textStyle="text-sm font-semibold" />
          </div>
          <p className="text-[11px] text-slate-400">
            {SUMMARY_CARD.duesOrders(t.dues.orders)} · {SUMMARY_CARD.duesNote}
          </p>
        </div>
      </div>
    );
  }

  if (!summary.performance) return null;
  const { current, previous } = summary.performance;
  return (
    <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
      <h3 className="text-sm font-semibold text-slate-800">{SUMMARY_CARD.performanceTitle}</h3>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-slate-500">
            <th className="pb-1.5 text-start font-normal" />
            <th className="pb-1.5 text-center font-medium">{current.label}</th>
            <th className="pb-1.5 text-center font-medium">{previous.label}</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key} className="border-t border-slate-100">
              <td className="py-1.5 text-slate-600">{row.label}</td>
              <td className="py-1.5 text-center font-semibold text-slate-800">{cell(current[row.key])}</td>
              <td className="py-1.5 text-center text-slate-600">{cell(previous[row.key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
