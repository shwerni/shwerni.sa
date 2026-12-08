// components
import { ConsultantOfMonthContextProvider } from "@/components/clients/shared/consultant-of-month";

// prisma data
import { getConsultantOfMonthCids } from "@/data/consultant-of-month";

// wraps a page that shows consultant cards: one cached read of the consultants of the month for
// every card under it (no query per card)
export async function ConsultantOfMonthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const cids = await getConsultantOfMonthCids();
  return (
    <ConsultantOfMonthContextProvider cids={cids}>
      {children}
    </ConsultantOfMonthContextProvider>
  );
}
