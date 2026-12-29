// components
import { Button } from "@/components/ui/button";
import CurrencyLabel from "../../shared/currency-label";

// prisma types
import { Package, SessionType } from "@/lib/generated/prisma/browser";

// schema
import { ReservationFormType } from "@/schemas";

// utils
import { cn } from "@/utils/utils";
import { packageSavings } from "@/utils/packages";

// constants
import { PACKAGE_SESSION_MINUTES } from "@/constants/pricing";

// types
import { Cost } from "@/types/data";

// icons
import { BadgePercent, Check, Clock } from "lucide-react";

import { UseFormReturn } from "react-hook-form";

// props
interface Props {
  costs: Cost;
  packages: Package[];
  form: UseFormReturn<ReservationFormType>;
}

const Packages = ({ packages, costs, form }: Props) => {
  if (packages.length === 0) return;

  const selectedSessions = form.watch("sessions");
  const sessionType = form.watch("sessionType");
  const isPackageSelected = sessionType === SessionType.MULTIPLE;

  const selectPackage = (pkg: Package) => {
    form.setValue("cost", { "30": pkg.cost, "45": pkg.cost, "60": pkg.cost });
    form.setValue("sessionType", SessionType.MULTIPLE);
    form.setValue("sessions", pkg.count);
    form.setValue("package", pkg.id);
    form.setValue("duration", "45", { shouldValidate: true });
  };

  return (
    <div className="mx-3 space-y-4 mb-10">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-2">
          <BadgePercent className="w-5 h-5 text-theme" />
          <h4 className="text-theme-700 text-base font-semibold">
            الباقات التوفيرية
          </h4>
        </div>
        <div className="flex items-center gap-1.5">
          <p className="text-xs text-gray-500">جميع جلسات الباقات مدتها</p>
          <span className="text-xs font-semibold text-gray-500">45 دقيقة</span>
          <Clock className="text-gray-500 w-3" />
        </div>
      </div>

      <div className="flex flex-col gap-3 mx-auto">
        {packages.slice(0, 3).map((pkg, index) => {
          // against one 45-minute session's price now (the campaign applied): the same rule as
          // the /packages cards and the agent (utils/packages.ts)
          const { percent, amount: savingsAmount } = packageSavings(
            costs[String(PACKAGE_SESSION_MINUTES)],
            pkg.count,
            pkg.cost,
          );
          const isActive = isPackageSelected && selectedSessions === pkg.count;

          return (
            pkg.isActive && (
              <div
                key={pkg.id}
                onClick={() => {
                  selectPackage(pkg);
                }}
                className={cn(
                  "flex flex-col justify-between sm:items-center sm:flex-row gap-5 max-w-10/12 sm:max-w-xl border rounded-md py-3 px-4 cursor-pointer transition-all duration-150",
                  isActive
                    ? "border-theme-700 bg-theme-50 ring-1 ring-theme-700/20"
                    : index % 2 === 0
                      ? "bg-theme-25 border-[#E5E7EB]"
                      : "bg-[#F9FAFB] border-[#E5E7EB]",
                )}
              >
                <div className="flex flex-row-reverse sm:flex-row justify-between gap-5">
                  {/* selector circle / checkmark */}
                  <div className="flex items-center gap-2.5">
                    {isActive ? (
                      <span className="flex items-center justify-center w-5 h-5 rounded-full bg-theme-700 shrink-0">
                        <Check className="w-3 h-3 text-white" strokeWidth={3} />
                      </span>
                    ) : (
                      <span className="w-5 h-5 rounded-full border-[1.5px] border-gray-300 shrink-0" />
                    )}
                    <h3
                      className={cn(
                        "text-base lg:text-lg font-bold w-22",
                        isActive ? "text-theme-700" : "text-gray-700",
                      )}
                    >
                      {pkg.count} جلسات
                    </h3>
                  </div>

                  <CurrencyLabel
                    amount={pkg.cost}
                    tax={15}
                    className={cn(
                      "text-lg font-bold",
                      isActive ? "text-theme-700" : "text-theme-700",
                    )}
                    size="lg"
                  />
                </div>

                <div className="flex items-center justify-between gap-5">
                  {percent > 0 && (
                    <div className="flex flex-col">
                      <p className="text-gray-500 font-bold text-xs">
                        توفر {Math.round(percent)}% مقارنة بالحجز الفردي
                      </p>
                      <p className="text-xs text-gray-400 font-semibold">
                        لقد وفرت {savingsAmount} ريال
                      </p>
                    </div>
                  )}
                  <Button
                    variant="primary"
                    className="px-8"
                    onClick={(e) => {
                      e.stopPropagation();
                      selectPackage(pkg);
                    }}
                  >
                    {isActive ? "تم الاختيار" : "اختر الآن"}
                  </Button>
                </div>
              </div>
            )
          );
        })}
      </div>
    </div>
  );
};

export default Packages;
