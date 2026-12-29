"use client";
// React & Next
import Link from "next/link";
import { useState } from "react";

// components
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// constants
import { CONSENT_DIALOG } from "@/constants/ai-agent/copy";

// icons
import { Loader2 } from "lucide-react";

// props
interface Props {
  open: boolean;
  // a guest: its own first sentence (its current chat only, kept 30 days)
  guest: boolean;
  // the endpoint saved the consent
  onAccepted: () => void;
}

// the consent endpoint: no body, the session's account (or the guest, by its cookie) accepts the
// current terms
async function acceptTerms(): Promise<boolean> {
  try {
    const response = await fetch("/shwerni-ai-agent/consent", { method: "POST" });
    const data = (await response.json()) as { ok?: boolean };
    return data?.ok === true;
  } catch {
    return false;
  }
}

// the consent, required before the first message (every visitor): what is saved, the terms link,
// "أوافق وأبدأ" and "رجوع للرئيسية". nothing is ticked for the client, and it can't be closed any
// other way (escape and a click outside do nothing): the composer stays off until it is accepted
export function ConsentDialog({ open, guest, onAccepted }: Props) {
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const accept = async () => {
    setSending(true);
    setFailed(false);
    const ok = await acceptTerms();
    setSending(false);
    if (!ok) return setFailed(true);
    onAccepted();
  };

  return (
    <Dialog open={open}>
      <DialogContent
        dir="rtl"
        showCloseButton={false}
        className="max-w-sm rounded-2xl"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle className="text-base">{CONSENT_DIALOG.title}</DialogTitle>
          <DialogDescription className="text-sm leading-6 text-slate-600">
            {guest ? CONSENT_DIALOG.guestFirst : CONSENT_DIALOG.first} {CONSENT_DIALOG.body} {CONSENT_DIALOG.saved}
          </DialogDescription>
        </DialogHeader>

        <Link href="/terms#ai-assistant" target="_blank" className="text-xs text-slate-700 underline">
          {CONSENT_DIALOG.terms}
        </Link>

        {failed && <p className="text-xs text-red-600">{CONSENT_DIALOG.failed}</p>}

        <DialogFooter className="gap-2 sm:justify-start">
          <button
            type="button"
            onClick={accept}
            disabled={sending}
            className="flex h-10 items-center justify-center gap-2 rounded-full bg-slate-900 px-5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
          >
            {sending && <Loader2 className="size-4 animate-spin" />}
            {CONSENT_DIALOG.accept}
          </button>
          <Link
            href="/"
            className="flex h-10 items-center justify-center rounded-full px-5 text-sm text-slate-600 ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
          >
            {CONSENT_DIALOG.home}
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
