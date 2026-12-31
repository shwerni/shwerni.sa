// React & Next
import Link from "next/link";

// components
import Title from "./shared/titles";
import Section from "./shared/section";
import { Separator } from "@/components/ui/separator";

// constants
import { PRIVACY_AR, PRIVACY_EN, PRIVACY_UPDATED, type PrivacyPolicy } from "@/constants/privacy";

// one language: the date, the intro and the sections, in the terms page's styles
function PolicyContent({ policy }: { policy: PrivacyPolicy }) {
  return (
    <>
      <div className="space-y-2">
        <p className="text-sm text-gray-600">
          <time dateTime={PRIVACY_UPDATED}>{policy.updated}</time>
        </p>
        <p>{policy.intro}</p>
      </div>
      {policy.sections.map((section) => (
        <section key={section.title} className="space-y-3">
          <h3 className="text-lg font-semibold">{section.title}</h3>
          <ul className="space-y-3 list-disc">
            {section.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          {section.links && (
            <div className="flex flex-wrap gap-5">
              {section.links.map((link) => (
                <Link key={link.href} href={link.href} className="text-theme underline">
                  {link.label}
                </Link>
              ))}
            </div>
          )}
        </section>
      ))}
    </>
  );
}

// the privacy policy: arabic, then english
export default function Privacy() {
  return (
    <Section>
      <Title as="h1" title={PRIVACY_AR.title} subTitle="كيف نجمع بياناتك ونستخدمها ونحميها" />
      <div className="w-3/4 my-5 mx-5 sm:mx-auto space-y-10">
        <PolicyContent policy={PRIVACY_AR} />
        <Separator className="w-11/12 max-w-100 mx-auto" />
        <div id="en" lang="en" dir="ltr" className="space-y-10 text-left scroll-mt-24">
          <h2 className="text-xl font-semibold">{PRIVACY_EN.title}</h2>
          <PolicyContent policy={PRIVACY_EN} />
        </div>
      </div>
    </Section>
  );
}
