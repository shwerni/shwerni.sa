// props
interface Props {
  text: string;
}

// the client's message, on the end side (left in rtl), like mirrored chat apps
export function UserBubble({ text }: Props) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-3xl rounded-se-md bg-slate-100 px-4 py-2.5 text-[15px] leading-7 text-slate-800">
        {text}
      </div>
    </div>
  );
}
