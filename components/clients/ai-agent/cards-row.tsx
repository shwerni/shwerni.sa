// utils
import { cn } from "@/utils/utils";

// props
interface Props {
  children: React.ReactNode;
  className?: string;
}

// a row of cards: horizontal scroll with snapping on mobile, wrapping from sm up
export function CardsRow({ children, className }: Props) {
  return (
    <div
      className={cn(
        "-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
