// components
import { Skeleton } from "@/components/ui/skeleton";
import { CardsRow } from "@/components/clients/ai-agent/cards-row";

// placeholder consultant cards while searchConsultants runs
export function ConsultantCardsSkeleton() {
  return (
    <CardsRow>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex w-64 shrink-0 flex-col gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-100">
          <div className="flex items-start gap-3">
            <Skeleton className="size-14 rounded-full" />
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
          <Skeleton className="h-8 w-full rounded-xl" />
        </div>
      ))}
    </CardsRow>
  );
}
