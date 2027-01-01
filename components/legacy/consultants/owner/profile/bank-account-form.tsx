"use client";
// React & Next
import React from "react";

// packages
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

// components
import { Form } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { ZToast } from "@/components/legacy/layout/toasts";
import LoadingBtn from "@/components/legacy/layout/loadingBtn";
import { BankSection } from "./bank-section";

// prisma types
import { BankAccount } from "@/lib/generated/prisma/client";

// schemas
import { createBankFormSchema } from "@/schemas/consultant/iban";

// handlers
import { saveBankAccount } from "@/actions/consultant";

// utils
import {
  bankFormDefaults,
  checkBankSave,
  type BankFormValues,
  type StoredBank,
} from "@/utils/bank-account";

// icons
import { Save } from "lucide-react";

// props
interface Props {
  bankAccount: BankAccount | null;
}

// consultant bank account form
export function BankAccountForm({ bankAccount }: Props) {
  // loading submit
  const [isSending, startSending] = React.useTransition();

  // the stored account (updates after a save): its arabic name is checked only once changed
  const [stored, setStored] = React.useState<StoredBank | null>(bankAccount);
  const context = { stored, required: true };

  // form
  const form = useForm<BankFormValues>({
    resolver: zodResolver(createBankFormSchema(context)),
    defaultValues: bankFormDefaults(bankAccount),
    mode: "onTouched",
  });

  // submit waits for valid bank details
  const values = useWatch({ control: form.control }) as BankFormValues;
  const bankReady = checkBankSave(values, context).ok;

  // on submit
  function onSubmit(data: BankFormValues) {
    startSending(() => {
      saveBankAccount(data).then((response) => {
        ZToast(response);
        // mark current values as saved
        if (!response.state) return;
        const saved = checkBankSave(data, context);
        if (saved.ok && saved.data) setStored(saved.data);
        form.reset(data);
      });
    });
  }

  return (
    <div className="my-5">
      <Form {...form}>
        <form
          dir="rtl"
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="max-w-162.5 sm:w-11/12 space-y-8"
        >
          <BankSection disabled={isSending} />

          {/* submit */}
          <Button
            type="submit"
            disabled={isSending || !bankReady}
            className="w-40 bg-zblue-200 rounded-2xl gap-1"
          >
            <LoadingBtn loading={isSending}>
              حفظ الحساب
              <Save className="w-5" />
            </LoadingBtn>
          </Button>
        </form>
      </Form>
    </div>
  );
}
