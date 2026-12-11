"use client";
// React & Next
import React from "react";

// packages
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

// components
import { toast } from "@/components/shared/toast";
import StepPayment from "@/components/clients/instant/reservation/steps/payment";
import StepDetails from "@/components/clients/instant/reservation/steps/details";

// utils
import { phoneNumber } from "@/utils";
import { calculatePayment } from "@/utils/admin/payments";

// handlers
import { Pay } from "@/actions/booking";
import { couponBeforePay } from "@/components/clients/shared/coupon-before-pay";

// utils
import { addNMinutes } from "@/utils/date";

// types
import { User } from "next-auth";
import { FinanceConfig } from "@/types/data";

// schema
import { InstantFormType, instantSchema } from "@/schemas/index";

// props
interface Props {
  user?: User;
  finance: FinanceConfig;
}

export default function InstantReservationForm({ user, finance }: Props) {
  // steps
  const [step, setStep] = React.useState(0);

  const { time, iso } = addNMinutes();

  // form
  const form = useForm<InstantFormType>({
    resolver: zodResolver(instantSchema),
    defaultValues: {
      // ui/ux data
      user: user?.id || "temp",
      order: "instant",
      duration: 30,
      date: iso,
      time,
      finance,
      // form
      name: "",
      phone: "",
      notes: "",
      couponCode: "",
    },
    mode: "onChange",
    reValidateMode: "onChange",
    shouldUnregister: false,
  });

  // validation steps
  const stepFields: Record<number, (keyof InstantFormType)[]> = {
    0: ["name", "phone"],
    1: ["couponCode", "method", "acceptTerms"],
  };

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

  async function onSubmit(data: InstantFormType) {
    // validate phones
    data.phone = phoneNumber(data.phone);

    // a code typed but not applied is applied first (the apply button's action): refused, its
    // message goes on the coupon field and pay stops; applied, the invoice shows it and pay goes on
    const coupon = await couponBeforePay(data, { order: "instant", cid: data.cid });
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
    <form
      onSubmit={form.handleSubmit(onSubmit, (errors) => {
        console.error("Form validation failed:", errors);
        toast.error({
          message: "يوجد أخطاء في النموذج، يرجى المراجعة",
        });
      })}
    >
      {/* reserver info */}
      {step === 0 && <StepDetails form={form} onNext={() => handleNext(1)} />}
      {/* payment */}
      {step === 1 && <StepPayment form={form} onBack={() => handleNext(0)} />}
    </form>
  );
}
