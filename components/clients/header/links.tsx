// React & Next
import Link from "next/link";

// utils
import { cn } from "@/utils/utils";

// constants
import { headerNavLinks } from "@/constants/menu";

export default function HeaderLinks({ path }: { path?: string }) {
  // return
  return (
    <div className="hidden xl:flex flex-row w-3/5 justify-center gap-3">
      {headerNavLinks.map((i, index) => (
        <Link
          key={index}
          href={i.link}
          className={cn([
            "font-medium px-5 py-1 mx-2 my-1 rounded",
            path === i.link ? "bg-theme-50" : "",
          ])}
        >
          <h3
            className={cn([
              "text-base",
              path === i.link ? "text-zblue-200" : "",
              i.badge ? "flex items-center gap-1.5" : "",
            ])}
          >
            {i.label}
            {i.badge && (
              <span className="rounded-full bg-theme/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-theme">
                {i.badge}
              </span>
            )}
          </h3>
        </Link>
      ))}
    </div>
  );
}
