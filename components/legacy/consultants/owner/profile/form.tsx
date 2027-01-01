"use client";
// React & Next
import React from "react";

// packages
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

// components
import { Form } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ZToast } from "@/components/legacy/layout/toasts";
import LoadingBtn from "@/components/legacy/layout/loadingBtn";
import { BasicInfoSection } from "./basic-info-section";
import { DocumentsSection } from "./documents-section";
import { ExpertiseSection } from "./expertise-section";
import { PricingSection } from "./pricing-section";
import { ProfileStatus } from "./profile-status";

// prisma types
import { GenderPreference } from "@/lib/generated/prisma/enums";
import { BankAccount, Consultant } from "@/lib/generated/prisma/client";

// handlers
import { saveConsultant } from "@/actions/consultant";

// schema
import {
  createProfileFormSchema,
  getProfileFormDefaults,
  isCertAlwaysRequired,
  yearsToDate,
  type DocumentField,
  type ProfilePricing,
  type ProfileFormValues,
} from "@/schemas/consultant/profile";

// utils
import { cn } from "@/utils/utils";
import { checkBankSave, type StoredBank } from "@/utils/bank-account";

// icons
import { AlertCircle, CirclePlus, Save } from "lucide-react";
import { BANK_SECTION_ID, BankSection } from "./bank-section";

// the bank section's fields, in the order they are shown
const BANK_FIELDS = [
  "holderName",
  "holderNameEn",
  "iban",
  "isInternational",
  "country",
  "bankName",
  "swiftCode",
] as const;

// props
interface Props {
  author: string;
  owner: Consultant | null;
  phone: string;
  bankAccount: BankAccount | null;
  // the price fields' rules: the pricing settings, his own lengths and stored prices
  pricing: ProfilePricing;
}

// consultant profile form
export default function CoProfileForm({
  author,
  owner,
  phone,
  bankAccount,
  pricing,
}: Props) {
  // loading submit
  const [isSending, startSending] = React.useTransition();

  // consultant (updates after create / save)
  const [consultant, setConsultant] = React.useState<
    Consultant | null | undefined
  >(owner);

  // per-field upload state; submit is blocked while any upload runs
  const [uploading, setUploading] = React.useState<
    Partial<Record<DocumentField, boolean>>
  >({});
  const isUploading = Object.values(uploading).some(Boolean);
  const setFieldUploading = React.useCallback(
    (name: DocumentField, value: boolean) =>
      setUploading((prev) => ({ ...prev, [name]: value })),
    [],
  );

  // every save needs valid bank details. the stored account (updates after a save) is for its
  // arabic name only: unchanged, it is never checked
  const [storedBank, setStoredBank] = React.useState<StoredBank | null>(
    bankAccount,
  );
  const bankContext = React.useMemo(
    () => ({ stored: storedBank, required: true }),
    [storedBank],
  );

  // schema depends on whether the license is required for this owner
  const certAlwaysRequired = isCertAlwaysRequired(owner);
  const schema = React.useMemo(
    () => createProfileFormSchema(certAlwaysRequired, pricing, bankContext),
    [certAlwaysRequired, pricing, bankContext],
  );

  // form
  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(schema),
    defaultValues: getProfileFormDefaults(owner, bankAccount, pricing),
    mode: "onTouched",
  });

  const { errors, submitCount } = form.formState;
  const hasErrors = submitCount > 0 && Object.keys(errors).length > 0;

  // submit waits for valid bank details; the other sections are checked on submit
  const [holderName, holderNameEn, iban, isInternational, country, bankName, swiftCode] =
    useWatch({
      control: form.control,
      name: BANK_FIELDS,
    });
  const bank = { holderName, holderNameEn, iban, isInternational, country, bankName, swiftCode };
  const bankCheck = checkBankSave(bank, bankContext);
  const bankReady = bankCheck.ok;

  // a save with invalid bank details: nothing is sent, the section is shown with its errors
  async function showBankErrors() {
    if (bankCheck.ok) return;
    ZToast({
      state: false,
      message:
        "لم يتم الحفظ، يرجى إكمال بيانات الحساب البنكي ومنها الاسم بالإنجليزية",
    });
    await form.trigger(BANK_FIELDS);
    const first = BANK_FIELDS.find((field) => bankCheck.errors[field]);
    if (first) form.setFocus(first);
    document
      .getElementById(BANK_SECTION_ID)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // the bank details come first: the save button stays clickable to lead to them
  function onFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (bankReady) return form.handleSubmit(onSubmit, onInvalid)(event);
    event.preventDefault();
    return showBankErrors();
  }

  // on submit (runs only when every field, including uploads, is valid)
  function onSubmit(values: ProfileFormValues) {
    const {
      image,
      cv,
      edu,
      cert,
      years,
      holderName,
      holderNameEn,
      iban,
      isInternational,
      country,
      bankName,
      swiftCode,
      ...profile
    } = values;

    startSending(() => {
      saveConsultant(
        author,
        phone,
        profile,
        image,
        cv,
        edu,
        cert,
        profile.nabout ?? "",
        profile.nexperiences,
        profile.neducation,
        profile.preference ?? GenderPreference.BOTH,
        yearsToDate(years).toISOString(),
        { holderName, holderNameEn, iban, isInternational, country, bankName, swiftCode },
      ).then((response) => {
        if (!response) return;
        // toast result
        ZToast(response);
        // update consultant + mark current values as saved
        if (response.state && response.consultant) {
          setConsultant(response.consultant);
          const saved = checkBankSave(values, bankContext);
          if (saved.ok && saved.data) setStoredBank(saved.data);
          form.reset(values);
        }
      });
    });
  }

  // on invalid: every error is already shown inline; first one is focused
  function onInvalid() {
    ZToast({
      state: false,
      message: "يرجى تصحيح الحقول المحددة باللون الأحمر",
    });
  }

  // return
  return (
    <>
      {/* status */}
      <ProfileStatus author={author} consultant={consultant} />

      <Separator className="w-3/4 my-3 mx-auto" />

      {/* profile form */}
      <Form {...form}>
        <form
          dir="rtl"
          noValidate
          onSubmit={onFormSubmit}
          className="max-w-180 sm:w-11/12 my-5 space-y-8"
          id="imp-data"
        >
          <BasicInfoSection disabled={isSending} />
          <ExpertiseSection disabled={isSending} />
          <PricingSection disabled={isSending} pricing={pricing} />
          <DocumentsSection
            author={author}
            disabled={isSending}
            certAlwaysRequired={certAlwaysRequired}
            onUploadingChange={setFieldUploading}
          />
          <BankSection disabled={isSending} />

          {/* submit bar: stays visible while scrolling a long form */}
          <div className="sticky bottom-0 z-10 -mx-2 flex flex-col gap-3 border-t border-zgrey-50 bg-background/95 px-2 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              {hasErrors && (
                <p className="flex items-center gap-1.5 text-xs text-red-500">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  بعض الحقول تحتاج إلى تصحيح
                </p>
              )}
              {isUploading && (
                <p className="text-xs text-muted-foreground">
                  جارٍ رفع الملفات، انتظر حتى يكتمل الرفع
                </p>
              )}
              {!bankReady && (
                <p className="text-xs text-muted-foreground">
                  أكمل بيانات الحساب البنكي، ومنها الاسم بالإنجليزية، لتتمكن من
                  الحفظ
                </p>
              )}
              {consultant && bankReady && !hasErrors && !isUploading && (
                <p className="text-xs text-muted-foreground">
                  تغيير الاسم أو الصورة أو النبذة قد يعيد الإعلان للمراجعة قبل
                  النشر
                </p>
              )}
            </div>
            <Button
              type="submit"
              disabled={isSending || isUploading}
              // looks disabled until the bank details are valid, but a click leads to them
              aria-disabled={!bankReady}
              className={cn(
                "w-full sm:w-44 shrink-0 bg-zblue-200 rounded-2xl gap-1",
                !bankReady && "opacity-50",
              )}
            >
              <LoadingBtn loading={isSending}>
                {consultant ? (
                  <>
                    حفظ التغييرات
                    <Save className="w-5" />
                  </>
                ) : (
                  <>
                    إنشاء الإعلان
                    <CirclePlus className="w-5" />
                  </>
                )}
              </LoadingBtn>
            </Button>
          </div>
        </form>
      </Form>
    </>
  );
}
