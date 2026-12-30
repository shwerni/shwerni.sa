// React & Next
import { Metadata } from "next";
import { notFound } from "next/navigation";

// components
import Section from "@/components/clients/shared/section";
import BackButton from "@/components/clients/sub-pages/questions/back";
import QuestionContent from "@/components/clients/sub-pages/questions/question";

// prisma data
import { getConsultant } from "@/data/consultant";
import { getQuestionByQid } from "@/data/question";
import { QuestionState } from "@/lib/generated/prisma/enums";

// seo
import { describe, missingPageMetadata, pageMetadata } from "@/components/seo/page-metadata";

interface Props {
  params: Promise<{ qid: string }>;
}

// meta data seo: the question itself. the same rule as the page: missing or not published is
// noindex (the page calls notFound())
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { qid } = await params;
  const qidN = Number(qid);
  const question = await getQuestionByQid(qidN);

  if (!question || question.status !== QuestionState.PUBLISHED) return missingPageMetadata;

  const asked = question.question.replace(/\s+/g, " ").trim();
  const title = question.title?.trim() || describe(asked, 70);
  // the question; a short one is followed by the start of the answer
  const description =
    asked.length >= 110 || !question.answer?.trim()
      ? describe(asked)
      : describe(`${asked} الإجابة: ${question.answer}`);

  return pageMetadata({ title, description, path: `questions/${qidN}`, type: "article" });
}

export default async function QuestionPage({ params }: Props) {
  const { qid } = await params;

  const question = await getQuestionByQid(Number(qid));

  if (!question || question.status !== QuestionState.PUBLISHED) notFound();

  return (
    <Section>
      <div className="w-11/12 max-w-3xl mx-auto mb-6">
        <BackButton />
      </div>
      <QuestionContent question={question} />
    </Section>
  );
}
