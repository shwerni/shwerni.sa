// the initiative «طمأنينة»'s small shared pieces: the pill, the meta row and the avatars. temporary

// components
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

// lib
import { cn } from "@/utils/utils";

// icons
import { CalendarDays, Clock, Gift, Timer } from "lucide-react";

// constants
import { TAMANINA } from "@/constants/initiative/tamanina";

// "مبادرة مجانية · اليوم فقط" with a soft pulsing dot (still when motion is reduced)
export function TamaninaPill({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full bg-theme-50 px-3 py-1 text-xs font-medium text-theme-700",
        className,
      )}
    >
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full rounded-full bg-theme/60 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2 rounded-full bg-theme" />
      </span>
      مبادرة مجانية · اليوم فقط
    </span>
  );
}

const META = [
  { label: "الأربعاء", Icon: CalendarDays },
  { label: "4 – 10 م", Icon: Clock },
  { label: `${TAMANINA.durationMinutes} دقيقة`, Icon: Timer },
  { label: "مجانًا", Icon: Gift },
];

// the day, the hours, the length and the price, slim
export function TamaninaMeta({ className }: { className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-600", className)}>
      {META.map(({ label, Icon }) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <Icon className="size-4 text-theme" strokeWidth={1.5} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

// the one photo (cid 383) has a frame drawn into the file (a blue and a grey arc, a grey ring).
// zoomed to the inside of its ring (radius ~400 of 1080, centered ~74px below the shown middle)
// so the face fills the circle like the letter avatar
const FRAMED_PHOTO_CROP = "scale-140 -translate-y-[9.6%]";

// a consultant's photo, or the name's first letter
export function TamaninaAvatar({
  name,
  image,
  className,
}: {
  name: string;
  image: string | null;
  className?: string;
}) {
  return (
    <Avatar className={cn("size-11 ring-2 ring-white", className)}>
      {image && (
        <AvatarImage src={image} alt={name} className={cn("object-cover", FRAMED_PHOTO_CROP)} />
      )}
      <AvatarFallback className="bg-theme-50 text-sm font-medium text-theme-700">
        {name.trim().charAt(0)}
      </AvatarFallback>
    </Avatar>
  );
}

// both consultants, overlapping, with their names
export function TamaninaAvatars({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="flex -space-x-3">
        {TAMANINA.consultants.map((c) => (
          <TamaninaAvatar key={c.cid} name={c.name} image={c.image} />
        ))}
      </div>
      <p className="text-sm text-gray-700">
        {TAMANINA.consultants.map((c) => c.name).join(" و")}
      </p>
    </div>
  );
}
