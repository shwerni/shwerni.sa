"use client";
// React & Next
import React from "react";

// packages
import { useFormContext, useWatch } from "react-hook-form";

// components
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { FormSection } from "./form-section";

// lib
import { cn } from "@/utils/utils";
import { checkSaudiIban, formatIbanInput } from "@/lib/api/gatewaies/iban";

// utils
import { ENGLISH_NAME_MAX, type BankFormValues } from "@/utils/bank-account";

// constants
import { getSaudiBank } from "@/constants/saudi-banks";
import { BANK_COUNTRIES } from "@/constants/bank-countries";

// icons
import { Landmark, TriangleAlert } from "lucide-react";

// where the form scrolls to when the bank details block a save
export const BANK_SECTION_ID = "bank-details";

// props
interface Props {
  disabled: boolean;
}

// account holder's names, iban + detected bank, and the details of a bank outside saudi arabia
export function BankSection({ disabled }: Props) {
  const { control, getValues, setValue, clearErrors } =
    useFormContext<BankFormValues>();

  const holderNameEn = useWatch({ control, name: "holderNameEn" }) ?? "";
  const isInternational = useWatch({ control, name: "isInternational" });
  const iban = useWatch({ control, name: "iban" }) ?? "";

  // detect bank live from the IBAN's embedded SAMA code
  const ibanCheck = isInternational ? null : checkSaudiIban(iban);
  const bank = ibanCheck?.ok ? getSaudiBank(ibanCheck.bankCode) : null;

  // each mode keeps its own number, so a tick by mistake loses nothing
  const otherNumber = React.useRef<string | null>(null);
  const onModeChange = (international: boolean) => {
    const current = getValues("iban");
    setValue("isInternational", international, { shouldDirty: true });
    setValue("iban", otherNumber.current ?? (international ? "" : "SA"), {
      shouldDirty: true,
    });
    otherNumber.current = current;
    clearErrors(["iban", "country", "bankName", "swiftCode"]);
  };

  return (
    <FormSection
      id={BANK_SECTION_ID}
      icon={Landmark}
      title="الحساب البنكي"
      description="لتحويل مستحقاتك، ولا يظهر للعملاء"
    >
      <div className="grid gap-6 sm:grid-cols-2">
        {/* arabic name */}
        <FormField
          control={control}
          name="holderName"
          render={({ field }) => (
            <FormItem className="content-start">
              <FormLabel>الاسم بالعربية كما في الحساب (اختياري)</FormLabel>
              <FormControl>
                <Input {...field} autoComplete="off" disabled={disabled} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* english name */}
        <FormField
          control={control}
          name="holderNameEn"
          render={({ field }) => (
            <FormItem className="content-start">
              <FormLabel>الاسم بالإنجليزية كما في الحساب البنكي</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  // no maxLength: a pasted name is never cut silently, the counter and the error show it
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  className="text-left"
                  disabled={disabled}
                />
              </FormControl>
              <FormDescription>
                مطلوب لتحويل مستحقاتك. اكتب الاسم الأول واسم العائلة بحروف
                إنجليزية كما هو مكتوب في حسابك البنكي.
              </FormDescription>
              <div className="flex items-center justify-between gap-2">
                <FormMessage />
                <span
                  className={cn(
                    "ms-auto text-xs tabular-nums",
                    holderNameEn.length > ENGLISH_NAME_MAX
                      ? "text-red-500"
                      : "text-muted-foreground",
                  )}
                >
                  {holderNameEn.length}/{ENGLISH_NAME_MAX}
                </span>
              </div>
              {/* why it's needed, shown until it's filled */}
              {!holderNameEn.trim() && (
                <p className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <TriangleAlert className="w-4 h-4 shrink-0" />
                  أضف اسمك بالإنجليزية كما في حسابك البنكي لنتمكن من تحويل
                  مستحقاتك
                </p>
              )}
            </FormItem>
          )}
        />
      </div>

      {/* iban, or the account number of a bank outside saudi arabia */}
      <FormField
        control={control}
        name="iban"
        render={({ field }) => (
          <FormItem className="sm:max-w-[calc(50%-0.75rem)]">
            <FormLabel>
              {isInternational ? "الآيبان أو رقم الحساب" : "رقم الآيبان"}
            </FormLabel>
            <FormControl>
              <Input
                {...field}
                // LTR so the 4-digit groups read in the correct order
                dir="ltr"
                inputMode={isInternational ? "text" : "numeric"}
                autoComplete="off"
                maxLength={isInternational ? 50 : 29}
                placeholder={
                  isInternational ? undefined : "SA00 0000 0000 0000 0000 0000"
                }
                className={cn(
                  "font-mono tracking-wider text-left",
                  isInternational && "uppercase",
                )}
                disabled={disabled}
                onChange={(e) =>
                  field.onChange(
                    isInternational
                      ? e.target.value
                      : formatIbanInput(e.target.value),
                  )
                }
              />
            </FormControl>
            {!isInternational && !bank && (
              <FormDescription>
                24 خانة تبدأ بـ SA، تجده في تطبيق البنك
              </FormDescription>
            )}
            {/* detected bank, as a confirmation */}
            {bank && (
              <p className="flex items-center gap-1.5 text-sm text-zblue-200">
                <Landmark className="w-4 h-4 shrink-0" />
                البنك: {bank.ar}
              </p>
            )}
            <FormMessage />
          </FormItem>
        )}
      />

      {/* bank outside saudi arabia */}
      <FormField
        control={control}
        name="isInternational"
        render={({ field }) => (
          <FormItem className="flex items-center gap-2">
            <FormControl>
              <Checkbox
                ref={field.ref}
                name={field.name}
                checked={field.value}
                onBlur={field.onBlur}
                onCheckedChange={(checked) => onModeChange(checked === true)}
                disabled={disabled}
              />
            </FormControl>
            <FormLabel>البنك ليس في المملكة العربية السعودية</FormLabel>
          </FormItem>
        )}
      />

      {isInternational && (
        <div className="grid gap-6 sm:grid-cols-2">
          {/* country */}
          <FormField
            control={control}
            name="country"
            render={({ field }) => (
              <FormItem className="content-start">
                <FormLabel>دولة البنك</FormLabel>
                <Select
                  dir="rtl"
                  value={field.value}
                  // the select reports "" when the form is reset: not a choice
                  onValueChange={(value) => value && field.onChange(value)}
                  onOpenChange={(open) => !open && field.onBlur()}
                  disabled={disabled}
                >
                  <FormControl>
                    <SelectTrigger ref={field.ref}>
                      <SelectValue placeholder="اختر الدولة" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent className="max-h-72">
                    {BANK_COUNTRIES.map(({ code, name }) => (
                      <SelectItem key={code} value={code}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* bank name */}
          <FormField
            control={control}
            name="bankName"
            render={({ field }) => (
              <FormItem className="content-start">
                <FormLabel>اسم البنك</FormLabel>
                <FormControl>
                  <Input {...field} autoComplete="off" disabled={disabled} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* swift */}
          <FormField
            control={control}
            name="swiftCode"
            render={({ field }) => (
              <FormItem className="content-start">
                <FormLabel>رمز السويفت (SWIFT/BIC)</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    className="font-mono tracking-wider text-left uppercase"
                    disabled={disabled}
                  />
                </FormControl>
                <FormDescription>8 أو 11 خانة</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      )}
    </FormSection>
  );
}
