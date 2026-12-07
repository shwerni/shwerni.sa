// components
import { ConsultantOfMonthContextProvider } from "@/components/clients/shared/consultant-of-month";

// prisma data
import { getConsultantOfMonthCid } from "@/data/consultant-of-month";

// wraps a page that shows consultant cards: one cached read of the consultant of the month for
// every card under it (no query per card)
export async function ConsultantOfMonthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const cid = await getConsultantOfMonthCid();
  return (
    <ConsultantOfMonthContextProvider cid={cid}>
      {children}
    </ConsultantOfMonthContextProvider>
  );
}
