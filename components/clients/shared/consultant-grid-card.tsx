// React & Next
import Link from "next/link";

// components
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import StarBadge from "@/components/clients/shared/star-badge";
import { CategoryBadge } from "@/components/shared/categories-badge";
import ConsultantImage from "@/components/clients/shared/consultant-image";
import { ConsultantOfMonthBadge } from "@/components/clients/shared/consultant-of-month";

// types
import { ConsultantItem } from "@/data/consultant";

// props
interface Props {
  consultant: ConsultantItem;
  // where the card links (default: his page)
  href?: string;
  // the word after the review count (default "تقييمات")
  reviewsLabel?: string;
}

// the vertical grid card of the consultant lists (/consultants, /freesessions, /event)
export function ConsultantGridCard({
  consultant,
  href = `/consultants/${consultant.cid}`,
  reviewsLabel = "تقييمات",
}: Props) {
  return (
    <Link href={href}>
      <Card className="h-64 w-44 py-3 border-none rounded-lg px-0!">
        <CardHeader className="hidden">
          <CardTitle className="hidden" />
          <CardDescription className="hidden" />
        </CardHeader>
        <CardContent className="flex flex-col items-center justify-between gap-3 h-11/12 px-0!">
          {/* consultant image */}
          <div className="relative">
            <ConsultantImage
              name={consultant.name}
              image={consultant.image}
              gender={consultant.gender}
            />
            {consultant.rate && consultant.rate > 0 ? (
              <StarBadge
                rate={consultant.rate}
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2"
                size="xs"
                variant="white"
              />
            ) : (
              ""
            )}
          </div>
          {/* name & category */}
          <div className="flex flex-col items-center gap-2">
            <h3 className="text-[1.1rem] text-theme-700 font-medium">
              {consultant.name}
            </h3>
            {/* category badge */}
            <CategoryBadge category={consultant.category} size="sm" />
            {/* consultant of the month (only on his card) */}
            <ConsultantOfMonthBadge cid={consultant.cid} />
          </div>
          {/* experince & rates */}
          <div className="inline-flex items-center gap-3">
            <h6 className="text-xs font-medium text-gray-500">
              خبرة {consultant.years > 0 ? consultant.years : 1} سنوات
            </h6>

            {consultant.review_count && consultant.review_count > 0 ? (
              <h6 className="text-xs font-medium text-gray-500">
                {/* the count and " <word>" as two text nodes, as the cards it replaced rendered them */}
                {consultant.review_count}
                {` ${reviewsLabel}`}
              </h6>
            ) : (
              ""
            )}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
