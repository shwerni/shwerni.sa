// React & Next
import React from "react";
import Image from "next/image";
import { cn } from "@/utils/utils";

// Props
interface Props {
  title: string;
  subTitle: string;
  variant?: "light" | "dark";
  // the title's tag: h1 where it is the page's main heading (same look either way)
  as?: "h1" | "h2";
}

const Title: React.FC<Props> = ({
  title,
  subTitle,
  variant = "dark",
  as: Heading = "h2",
}: Props) => {
  return (
    <div className="flex flex-col items-center justify-between gap-1">
      <h5
        className={cn(
          "text-base font-normal",
          variant === "dark" ? "text-black" : "text-white"
        )}
      >
        {subTitle}
      </h5>
      <div className="flex items-end gap-4">
        <Image
          src="/svg/shwerni-logo-r.svg"
          alt="shwerni"
          width={12} 
          height={12}
        />
        <Heading
          className={cn(
            "text-xl font-semibold",
            variant === "dark" ? "text-black" : "text-white"
          )}
        >
          {title}
        </Heading>
        <Image
          src="/svg/shwerni-logo-l.svg"
          alt="shwerni"
          width={12}
          height={12}
        />
      </div>
    </div>
  );
};

export default Title;
