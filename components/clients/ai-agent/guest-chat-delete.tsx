"use client";
// React & Next
import { useState } from "react";

// components
import { removeChat } from "@/components/clients/ai-agent/chat-sidebar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// constants
import { CHAT_SIDEBAR } from "@/constants/ai-agent/copy";

// icons
import { Loader2, Trash2 } from "lucide-react";

// props
interface Props {
  // the guest's current saved conversation
  conversationId: string;
  // it was deleted: a new conversation
  onDeleted: () => void;
}

// a guest's "حذف المحادثة": a guest has no chat list (a shared device never shows another visitor's
// chats), only this button for the current chat. it asks first, like the sidebar's, then really
// deletes the chat and its messages (the endpoint checks it is this guest's)
export function GuestChatDelete({ conversationId, onDeleted }: Props) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState(false);

  const confirmDelete = async () => {
    setRemoving(true);
    setFailed(false);
    const ok = await removeChat(conversationId);
    setRemoving(false);
    if (!ok) return setFailed(true);
    setOpen(false);
    onDeleted();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={CHAT_SIDEBAR.delete}
        title={CHAT_SIDEBAR.delete}
        className="flex size-9 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-50 hover:text-red-600"
      >
        <Trash2 className="size-4.5" strokeWidth={1.5} />
      </button>

      <Dialog open={open} onOpenChange={(value) => !removing && setOpen(value)}>
        <DialogContent dir="rtl" showCloseButton={false} className="max-w-sm rounded-2xl">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle className="text-base">{CHAT_SIDEBAR.deleteTitle}</DialogTitle>
            <DialogDescription className="text-sm text-slate-600">{CHAT_SIDEBAR.deleteBody}</DialogDescription>
          </DialogHeader>
          {failed && <p className="text-xs text-red-600">{CHAT_SIDEBAR.failed}</p>}
          <DialogFooter className="gap-2 sm:justify-start">
            <button
              type="button"
              onClick={() => void confirmDelete()}
              disabled={removing}
              className="flex h-10 items-center justify-center gap-2 rounded-full bg-red-600 px-5 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {removing && <Loader2 className="size-4 animate-spin" />}
              {CHAT_SIDEBAR.deleteConfirm}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={removing}
              className="h-10 rounded-full px-5 text-sm text-slate-600 ring-1 ring-slate-200 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              {CHAT_SIDEBAR.cancel}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
