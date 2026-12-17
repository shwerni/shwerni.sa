// React & Next
import Link from "next/link";
import Image from "next/image";

// components
import { CardsRow } from "@/components/clients/ai-agent/cards-row";

// types
import type { AgentArticle } from "@/types/ai-agent";

// icons
import { BookOpen } from "lucide-react";

// props
interface Props {
  articles: AgentArticle[];
}

// real articles from searchArticles, each linking to its page
export function ArticleCards({ articles }: Props) {
  if (articles.length === 0) return null;

  return (
    <CardsRow>
      {articles.map((a) => (
        <Link
          key={a.aid}
          href={a.url}
          className="flex w-60 shrink-0 snap-start flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-100 transition-colors hover:ring-slate-200"
        >
          <div className="relative h-28 w-full bg-slate-100">
            <Image src={a.image} alt={a.title} fill sizes="240px" className="object-cover" />
          </div>
          <div className="flex flex-1 flex-col gap-1.5 p-3">
            <h3 className="line-clamp-2 text-sm font-medium text-slate-800">{a.title}</h3>
            <p className="line-clamp-2 text-xs text-slate-500">{a.excerpt}</p>
            <div className="mt-auto flex items-center gap-1 pt-1 text-[11px] text-slate-400">
              <BookOpen className="size-3.5" strokeWidth={1.5} />
              <span>{a.minutes > 0 ? `${a.minutes} دقائق للقراءة` : "قراءة سريعة"}</span>
              {a.author && <span className="truncate">· {a.author}</span>}
            </div>
          </div>
        </Link>
      ))}
    </CardsRow>
  );
}
