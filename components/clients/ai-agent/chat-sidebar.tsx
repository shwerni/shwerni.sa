"use client";
// React & Next
import { useEffect, useState } from "react";

// components
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

// constants
import { CHAT_SIDEBAR } from "@/constants/ai-agent/copy";

// icons
import { Loader2, MessageSquare, SquarePen, Trash2 } from "lucide-react";

// one saved chat as the endpoint lists it: its topic (set by code) and when it last moved
type ChatRow = { id: string; topic: string; updatedAt: string };

// props
interface Props {
  // the account accepted the terms (its chats are saved)
  consent: boolean;
  // the open conversation, null for a new one
  current: string | null;
  // changes when the list may have moved (a reply ended, a conversation started)
  refreshKey: number;
  // the mobile sheet
  sheetOpen: boolean;
  onSheetOpenChange: (open: boolean) => void;
  onNew: () => void;
  // open a saved chat: false when it couldn't be loaded
  onOpen: (id: string) => Promise<boolean>;
  onDeleted: (id: string) => void;
  // the consent dialog again
  onEnable: () => void;
}

// riyadh's calendar date, western digits like the rest of the site
const dateFormat = new Intl.DateTimeFormat("ar-u-nu-latn", { timeZone: "Asia/Riyadh", day: "numeric", month: "long" });
const dateOf = (iso: string) => dateFormat.format(new Date(iso));

// the chats endpoint: the latest AI_AGENT_SIDEBAR_CHATS, or all of them
async function loadChats(all: boolean): Promise<{ chats: ChatRow[]; more: boolean } | null> {
  try {
    const response = await fetch(`/shwerni-ai-agent/chats${all ? "?all=1" : ""}`, { cache: "no-store" });
    const data = (await response.json()) as { ok?: boolean; chats?: ChatRow[]; more?: boolean };
    return data?.ok === true && Array.isArray(data.chats) ? { chats: data.chats, more: !!data.more } : null;
  } catch {
    return null;
  }
}

// the delete endpoint: an account's chat here, a guest's current chat (guest-chat-delete.tsx)
export async function removeChat(id: string): Promise<boolean> {
  try {
    const response = await fetch(`/shwerni-ai-agent/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
    const data = (await response.json()) as { ok?: boolean };
    return data?.ok === true;
  } catch {
    return false;
  }
}

// the saved chats: a side panel on wide screens, a sheet on phones. "محادثة جديدة", the latest chats
// (topic + date) and "عرض الكل", each with a delete that asks first. without the consent it says the
// chats aren't saved, with the way to turn it on
export function ChatSidebar(props: Props) {
  const { consent, current, refreshKey, sheetOpen, onSheetOpenChange } = props;
  const [chats, setChats] = useState<ChatRow[]>([]);
  const [more, setMore] = useState(false);
  const [all, setAll] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ChatRow | null>(null);
  const [removing, setRemoving] = useState(false);
  const [reload, setReload] = useState(0);

  // the list, again whenever it may have moved; an older answer is ignored
  useEffect(() => {
    let live = true;
    void loadChats(all).then((list) => {
      if (!live) return;
      setLoaded(true);
      setFailed(!list);
      if (!list) return;
      setChats(list.chats);
      setMore(list.more);
    });
    return () => {
      live = false;
    };
  }, [all, consent, refreshKey, reload]);

  const open = async (id: string) => {
    setOpening(id);
    const ok = await props.onOpen(id);
    setOpening(null);
    setFailed(!ok);
    if (ok) onSheetOpenChange(false);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setRemoving(true);
    const ok = await removeChat(deleting.id);
    setRemoving(false);
    if (!ok) return setFailed(true);
    setChats((rows) => rows.filter((row) => row.id !== deleting.id));
    props.onDeleted(deleting.id);
    setDeleting(null);
    setReload((key) => key + 1);
  };

  const panel = (
    <div className="flex h-full flex-col gap-3 p-3">
      <button
        type="button"
        onClick={() => {
          props.onNew();
          onSheetOpenChange(false);
        }}
        className="flex h-10 items-center gap-2 rounded-full px-3.5 text-sm text-slate-700 ring-1 ring-slate-200 transition-colors hover:bg-slate-50"
      >
        <SquarePen className="size-4" strokeWidth={1.5} />
        {CHAT_SIDEBAR.newChat}
      </button>

      {!consent && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          <p>{CHAT_SIDEBAR.notSaved}</p>
          <button type="button" onClick={props.onEnable} className="font-medium text-slate-800 underline">
            {CHAT_SIDEBAR.enable}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        <p className="px-1 pb-1 text-xs font-medium text-slate-500">{CHAT_SIDEBAR.title}</p>
        {chats.length === 0 && loaded && <p className="px-1 text-xs text-slate-400">{CHAT_SIDEBAR.empty}</p>}
        {chats.map((chat) => (
          <div
            key={chat.id}
            className={`group flex items-center gap-1 rounded-xl ${chat.id === current ? "bg-slate-100" : "hover:bg-slate-50"}`}
          >
            <button
              type="button"
              onClick={() => void open(chat.id)}
              disabled={opening !== null}
              className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-start"
            >
              {opening === chat.id ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-slate-400" />
              ) : (
                <MessageSquare className="size-4 shrink-0 text-slate-400" strokeWidth={1.5} />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-slate-800">{chat.topic}</span>
                <span className="block text-[11px] text-slate-400">{dateOf(chat.updatedAt)}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setDeleting(chat)}
              aria-label={CHAT_SIDEBAR.delete}
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white hover:text-red-600"
            >
              <Trash2 className="size-4" strokeWidth={1.5} />
            </button>
          </div>
        ))}
        {(more || all) && (
          <button
            type="button"
            onClick={() => setAll((value) => !value)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            {all ? CHAT_SIDEBAR.showLess : CHAT_SIDEBAR.showAll}
          </button>
        )}
        {!loaded && <p className="px-1 text-xs text-slate-400">{CHAT_SIDEBAR.loading}</p>}
        {failed && <p className="px-1 text-xs text-red-600">{CHAT_SIDEBAR.failed}</p>}
      </div>
    </div>
  );

  return (
    <>
      {/* wide screens: a side panel */}
      <aside className="hidden w-64 shrink-0 border-e border-slate-100 md:block">{panel}</aside>

      {/* phones: a sheet from the start side */}
      <Sheet open={sheetOpen} onOpenChange={onSheetOpenChange}>
        <SheetContent side="right" dir="rtl" hidex className="w-72 p-0 md:hidden">
          <SheetTitle className="sr-only">{CHAT_SIDEBAR.title}</SheetTitle>
          {panel}
        </SheetContent>
      </Sheet>

      {/* the delete asks first: a real delete of the chat and its messages */}
      <Dialog open={deleting !== null} onOpenChange={(value) => !value && !removing && setDeleting(null)}>
        <DialogContent dir="rtl" showCloseButton={false} className="max-w-sm rounded-2xl">
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle className="text-base">{CHAT_SIDEBAR.deleteTitle}</DialogTitle>
            <DialogDescription className="text-sm text-slate-600">{CHAT_SIDEBAR.deleteBody}</DialogDescription>
          </DialogHeader>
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
              onClick={() => setDeleting(null)}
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
