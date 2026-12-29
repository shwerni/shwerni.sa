"use client";
// React & Next
import React from "react";

// packages
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

// components
import { toast } from "@/components/shared/toast";
import { Stepper } from "@/components/clients/consultants/reservation/stepper";
import StepPayment from "@/components/clients/consultants/reservation/steps/payment";
import StepDetails from "@/components/clients/consultants/reservation/steps/details";
import StepDateTime from "@/components/clients/consultants/reservation/steps/date-time";

// utils
import { phoneNumber } from "@/utils";
import { calculatePayment } from "@/utils/admin/payments";
import { defaultBookingDuration } from "@/utils/pricing";

// handlers
import { Pay } from "@/actions/booking";
import { couponBeforePay } from "@/components/clients/shared/coupon-before-pay";

// prisma types
import { SessionType, Weekday } from "@/lib/generated/prisma/enums";

// types
import { User } from "next-auth";
import { Cost, FinanceConfig } from "@/types/data";

// schema
import { ReservationFormType, reservationSchema } from "@/schemas/index";

// icons
import { CalendarDays, CircleCheck } from "lucide-react";
import { Package } from "@/lib/generated/prisma/client";
import Packages from "./packages";

// props
interface Props {
  cid: number;
  unavailable: Weekday[];
  cost: Cost;
  original?: Cost;
  // the consultant's effective single-session lengths (the duration options)
  durations: number[];
  discount?: { did: number; label: string; durations: number[] } | null;
  finance: FinanceConfig;
  user?: User;
  consultant: string;
  packages: Package[];
  collaboration?: string;
}

export default function ReservationForm({
  cid,
  user,
  cost,
  original,
  durations,
  discount,
  finance,
  consultant,
  packages,
  unavailable,
  collaboration,
}: Props) {
  // steps labels
  const steps = ["التاريخ والوقت", "بيانات الاستشارة", "التأكيد والدفع"];

  // steps
  const [step, setStep] = React.useState(0);

  // form
  const form = useForm<ReservationFormType>({
    resolver: zodResolver(reservationSchema),
    defaultValues: {
      // ui/ux data
      user: user?.id || "temp",
      order: "consultant",
      cid,
      consultant,
      collaboration,
      cost,
      finance,
      unavailable,
      // form
      name: "",
      phone: "",
      notes: "",
      // 30 when offered, else the first offered length
      duration: defaultBookingDuration(durations),
      hasBeneficiary: false,
      beneficiaryName: "",
      beneficiaryPhone: "",
      couponCode: "",
      package: null,
    },
    mode: "onChange",
    reValidateMode: "onChange",
    shouldUnregister: false,
  });

  // validation steps
  const stepFields: Record<number, (keyof ReservationFormType)[]> = {
    0: ["date", "time"],
    1: [
      "name",
      "phone",
      "duration",
      "hasBeneficiary",
      "beneficiaryName",
      "beneficiaryPhone",
    ],
    2: ["couponCode", "method", "acceptTerms"],
  };

  const [selectedSessions, sessionType, selectedCost] = useWatch({
    control: form.control,
    name: ["sessions", "sessionType", "cost"],
  });

  const isPackageSelected = sessionType === "MULTIPLE";

  // handle next
  const handleNext = async (number: number) => {
    // if loading or sumbiting
    if (form.formState.isLoading || form.formState.isSubmitting) return;

    // fields
    const fields = stepFields[step];
    const isValid = await form.trigger(fields);

    // validate
    if (!isValid && number > step) {
      // error
      // const errorField = fields.find((field) => form.formState.errors[field]);
      // description:
      //   (errorField &&
      //     (form.formState.errors[errorField] as FieldError).message) ||
      //   "الرجاء ملء الحقول المطلوبة بشكل صحيح",

      // toast
      toast.info({
        title: steps[step],
        message: "الرجاء ملء الحقول المطلوبة بشكل صحيح",
      });

      // return
      return;
    }

    // update step
    setStep(number);

    // scroll to top of #reserve
    const reserveDiv = document.getElementById("reserve");
    reserveDiv?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // cancel handler
  const handleCancelPackage = () => {
    form.setValue("cost", cost);
    form.setValue("sessionType", SessionType.ONCE);
    form.setValue("sessions", 1);
    form.setValue("package", null);
    form.setValue("duration", defaultBookingDuration(durations), {
      shouldValidate: true,
    });
  };

  async function onSubmit(data: ReservationFormType) {
    // validate phones
    data.phone = phoneNumber(data.phone);
    data.beneficiaryPhone =
      data.beneficiaryPhone && phoneNumber(data.beneficiaryPhone);

    // a code typed but not applied is applied first (the apply button's action): refused, its
    // message goes on the coupon field and pay stops; applied, the invoice shows it and pay goes on
    const coupon = await couponBeforePay(data, {
      order: "consultant",
      cid: data.cid,
      duration: data.duration,
      package: data.package,
    });
    if (coupon.state === "refused") {
      form.setError("couponCode", { message: coupon.message }, { shouldFocus: true });
      return;
    }
    if (coupon.state === "applied" && coupon.justApplied) {
      form.setValue("couponCode", coupon.code);
      form.setValue("couponPercent", coupon.percent);
    }
    // Pay gets the applied coupon (with the percent the invoice showed, which Pay checks) or none
    data.couponCode = coupon.state === "applied" ? coupon.code : undefined;
    data.couponPercent = coupon.state === "applied" ? coupon.percent : undefined;

    // pay
    const result = await Pay(data);

    if (!result || result.state === false) {
      toast.error({
        message: result?.message ?? "حدث خطأ ما، برجاء المحاولة مرة أخرى",
      });
    }
  }

  return (
    <div id="reserve" className="space-y-3">
      {/* Packages */}
      {/* the saving is against one 45-minute session's price now: the campaign applied (cost) */}
      <Packages costs={cost} packages={packages} form={form} />
      {/* reserve section */}
      <div className="w-fit mx-auto flex items-center gap-2 px-5 py-1.5 rounded-full bg-theme-25 border border-blue-100">
        <CalendarDays className="text-theme w-5" />
        <h3 className="text-base font-semibold">الحجز</h3>
      </div>
      {/* main */}
      <div className="bg-theme-25 px-4 sm:px-5 pb-5">
        <div className="max-w-4xl mx-auto">
          <Stepper step={step} steps={steps} />

          {/* package selection banner */}
          {isPackageSelected && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border border-theme mb-3">
              <div className="inline-flex items-center gap-1.5">
                <CircleCheck className="size-4 text-green-400" />
                <p className="text-sm font-semibold text-theme-700">
                  تم اختيار باقة {selectedSessions} جلسات
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelPackage}
                className="text-xs text-gray-600 hover:text-gray-700 underline whitespace-nowrap transition-colors"
              >
                إلغاء الباقة
              </button>
            </div>
          )}

          <div className="bg-white py-10 px-3 sm:px-6 rounded-lg shadow">
            <form onSubmit={form.handleSubmit(onSubmit)}>
              {/* date & time */}
              {step === 0 && (
                <StepDateTime form={form} onNext={() => handleNext(1)} />
              )}

              {/* reserver info */}
              {step === 1 && (
                <StepDetails
                  form={form}
                  original={original}
                  durations={durations}
                  onNext={() => handleNext(2)}
                  onBack={() => handleNext(0)}
                />
              )}

              {/* payment */}
              {step === 2 && (
                <StepPayment
                  form={form}
                  onBack={() => handleNext(1)}
                  discountDurations={discount?.durations}
                />
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
