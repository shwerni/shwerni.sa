import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  SUPPORT_EMAIL,
  SUPPORT_EMAIL_ENABLED,
  frequentQuestions,
  socialMedia,
} from "@/constants/data";
import { WhatsappContactForm } from "@/components/clients/contact/whatsapp-form";
import { Earth, Mail, Phone } from "lucide-react";
import CopyButton from "@/components/shared/copy-button";
import Image from "next/image";
import Link from "next/link";
import { LinkButton } from "@/components/shared/link-button";
import { PageJsonLd } from "@/components/seo/page-json-ld";

// React & Next
import type { Metadata } from "next";

// seo
import { pageMetadata } from "@/components/seo/page-metadata";

// meta data seo: extends defaultMetaApi (root layout); the title template adds "| شاورني"
const title = "تواصل معنا";
const fullTitle = `${title} | شاورني`;
// the channels the page shows (the email only while SUPPORT_EMAIL_ENABLED)
const channels = SUPPORT_EMAIL_ENABLED
  ? "واتساب أو الهاتف أو البريد الإلكتروني"
  : "واتساب أو الهاتف";
const description = `تواصل مع فريق شاورني عبر ${channels}، واقرأ إجابات الأسئلة الشائعة عن اختيار المختص وطلب الاستشارة وتكلفتها وخيارات الدفع.`;

export const metadata: Metadata = pageMetadata({ title, description, path: "contact-us" });

const Page = () => {
  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <PageJsonLd
        type="ContactPage"
        path="contact-us"
        name={fullTitle}
        description={description}
      />
      {/* frequent questions */}
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-5">
          <h3 className="text-theme-700 text-xl sm:text-2xl font-semibold">
            الأسئلة الشائعة
          </h3>
          <div className="h-1 w-28 bg-gray-200 rounded" />
        </div>
        <Accordion type="single" collapsible>
          {frequentQuestions.map((i, index) => (
            <AccordionItem
              value={String(index)}
              key={index}
              className="px-3 data-[state=open]:bg-theme-25 rounded"
            >
              <AccordionTrigger className="[&>svg]:bg-gray-100 [&>svg]:rounded-full [&>svg]:w-8 [&>svg]:h-8 [&>svg]:p-2 hover:no-underline">
                <div className="inline-flex items-center gap-3">
                  <span className="text-xl sm:text-2xl font-semibold text-[#AAD6F8]">
                    0{index + 1}
                  </span>
                  <span className="text-theme-700 text-base sm:text-lg font-semibold">
                    {i.title}
                  </span>
                </div>
              </AccordionTrigger>
              <AccordionContent className="font-medium text-sm data-[state=open]:bg-theme-25">
                {i.desc}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
      {/* contact */}
      <div className="py-6 space-y-8">
        <div className="flex flex-col items-center gap-5">
          <h1 className="text-theme-700 text-xl sm:text-2xl font-semibold">
            تواصل معنا
          </h1>
          <h5 className="text-sm text-gray-500 font-medium">
            يمكنك التواصل معنا دوماً لأي استفسار على مدى 24/7
          </h5>
          <div className="h-1 w-28 bg-gray-200 rounded" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 px-5">
          {/* contact form: opens our whatsapp with the visitor's text already written */}
          <WhatsappContactForm />
          {/* contact info */}
          <div className="space-y-5">
            <div className="flex flex-col gap-3">
              <div className="bg-[#0794551a] py-4 px-6 rounded-lg space-y-2.5 border-[#E5E7EB]">
                <h3 className="text-sm font-semibold">لديك سؤال أو استفسار؟</h3>
                <p className="text-sm">
                  تواصل معنا عبر واتساب، وسيقوم فريقنا بالرد عليك ومساعدتك في
                  أسرع وقت
                </p>
                <div className="flex justify-end w-full">
                  <LinkButton
                    className="bg-[#34BE8F] text-white"
                    href="https://wa.me/966554117879"
                  >
                    فتح واتساب
                  </LinkButton>
                </div>
              </div>
            </div>
            <div className="w-full inline-flex items-center gap-3 px-5 py-2.5 bg-gray-50 rounded-md">
              <Earth className="w-4 text-theme" />
              <span>السعودية - الرياض</span>
            </div>
            <div className="w-full inline-flex items-center justify-between px-5 py-2.5 bg-gray-50 rounded-md">
              <div className="inline-flex items-center gap-3">
                <Phone className="w-4 text-theme" />
                <span className="text-sm font-medium">+966 554117879</span>
              </div>
              <CopyButton
                hideLabel
                value="966554117879"
                size="sm"
                iconClassName="text-theme bg-transparent"
              />
            </div>
            {/* the support email, only while its mailbox works (constants/data.ts) */}
            {SUPPORT_EMAIL_ENABLED && (
              <div className="w-full inline-flex items-center justify-between px-5 py-2.5 bg-gray-50 rounded-md">
                <div className="inline-flex items-center gap-3">
                  <Mail className="w-4 text-theme" />
                  <span className="text-sm font-medium">{SUPPORT_EMAIL}</span>
                </div>
                <CopyButton
                  hideLabel
                  value={SUPPORT_EMAIL}
                  size="sm"
                  iconClassName="text-theme bg-transparent"
                />
              </div>
            )}
            <div className="w-full inline-flex items-center justify-between px-5 py-2.5 bg-gray-400 rounded-md">
              <span className="text-white text-sm font-semibold">
                تابعنا على{" "}
              </span>
              <div>
                <div className="flex items-center gap-5">
                  {socialMedia.map((i, index) => (
                    <Link key={index} href={i.link}>
                      <Image
                        src={"/svg/footer/" + i.icon}
                        alt={i.label}
                        width={20}
                        height={20}
                      />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Page;
