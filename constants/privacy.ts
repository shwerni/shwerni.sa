// the privacy policy shown on /privacy: arabic first, the same sections in english below.
// based on the app's privacy screen (its constants/privacy.ts), with what is different on the
// website said as it is here (the ad and analytics pixels, the saved assistant chats). when one
// changes, update the other, both languages and PRIVACY_UPDATED

export interface PrivacyLink {
  label: string;
  href: string;
}

export interface PrivacySection {
  title: string;
  points: string[];
  links?: PrivacyLink[];
}

export interface PrivacyPolicy {
  title: string;
  updated: string;
  intro: string;
  sections: PrivacySection[];
}

// when the text last changed
export const PRIVACY_UPDATED = "2027-01-01";

const DELETE_PATH = "/account/delete";
const CONTACT_PATH = "/contact-us";
const WHATSAPP = "https://wa.me/966554117879";

export const PRIVACY_AR: PrivacyPolicy = {
  title: "سياسة الخصوصية",
  updated: "آخر تحديث: 1 يناير 2027",
  intro:
    "توضح هذه السياسة كيف تجمع منصة شاورني، التابعة لمكتب مشاورة للخدمات التجارية، بياناتك وتستخدمها وتشاركها وتحميها عند استخدامك للموقع أو التطبيق.",
  sections: [
    {
      title: "البيانات التي نجمعها",
      points: [
        "بيانات الحساب: الاسم ورقم الجوال، والبريد الإلكتروني إن وجد.",
        "بيانات الحجوزات والطلبات: المستشار والموعد ومدة الجلسة وطريقة الدفع وسجل المدفوعات والمحفظة، سواء حجزت بحساب أو كزائر.",
        "ما تكتبه أو ترفعه بنفسك: نص الاستشارة عند الحجز، ورسائل المحادثة مع المستشار وملفاتها، ومستندات طلبات الترافع، ونتائج المقاييس. وقد تتضمن معلومات عن حالتك النفسية أو الأسرية أو القانونية.",
        "محادثاتك مع مساعد شاورني ومع فريق الدعم.",
        "البلاغات التي ترسلها عن محادثة أو رسالة، ومن حظرتهم.",
        "للمستشارين: الصورة الشخصية والسيرة الذاتية والشهادات والبيانات المهنية وبيانات الحساب البنكي لتحويل المستحقات.",
        "بيانات الجهاز والاتصال: رمز الإشعارات ورمز المكالمات في التطبيق، وعنوان الإنترنت (IP) ونوع الجهاز أو المتصفح.",
        "بيانات استخدام الموقع التي تجمعها ملفات الارتباط وأدوات القياس والإعلان الموضحة أدناه.",
        "لا نجمع موقعك الجغرافي الدقيق ولا جهات الاتصال في جهازك.",
      ],
    },
    {
      title: "لماذا نستخدم بياناتك",
      points: [
        "إنشاء حسابك وتسجيل الدخول والتحقق من رقم جوالك.",
        "حجز الجلسات وتنفيذها، وإرسال التأكيدات والتذكيرات والإشعارات.",
        "معالجة المدفوعات والاسترداد والفواتير وإدارة المحفظة.",
        "التواصل بينك وبين المستشار عبر المحادثة والجلسات.",
        "الرد على استفساراتك عبر المساعد وفريق الدعم.",
        "حماية المنصة ومستخدميها، ومراجعة البلاغات، ومنع إساءة الاستخدام وتبادل وسائل التواصل الخارجية في المحادثة.",
        "قياس أداء الموقع وحملاتنا الإعلانية وتحسينهما.",
        "الوفاء بالمتطلبات النظامية والمحاسبية.",
      ],
    },
    {
      title: "الجلسات الصوتية والمرئية",
      points: ["تتم الجلسات مباشرة بينك وبين المستشار، ولا نسجّل الصوت أو الصورة ولا نحتفظ بها."],
    },
    {
      title: "مع من نشارك بياناتك",
      points: [
        "لا نبيع بياناتك. نشارك ما يلزم فقط مع مزودي الخدمات التاليين:",
        "ميسر (Moyasar) وتابي (Tabby): معالجة المدفوعات والتقسيط. تُدخل بيانات بطاقتك لدى بوابة الدفع ولا نحتفظ بها.",
        "LiveKit وGoogle Meet: الاتصال أثناء الجلسات.",
        "Expo وGoogle Firebase وApple: إيصال إشعارات التطبيق ومكالماته إلى جهازك.",
        "واتساب (Meta): إرسال رموز التحقق والتأكيدات والتذكيرات ورسائل الدعم.",
        "UploadThing: تخزين الملفات والصور التي تُرفع إلى المنصة.",
        "OpenAI: الرد على رسائلك في مساعد شاورني، والتحقق من خلو رسائل المحادثة من وسائل التواصل الخارجية. تصلها نصوص هذه الرسائل، وقد يصلها اسمك في الحساب مع رسائل المساعد. المساعد ليس استشارة نفسية أو طبية أو قانونية، ولا يصلح لحالات الطوارئ.",
        "تيليجرام (Telegram): تنبيه فريق شاورني الداخلي بالطلبات والبلاغات لمتابعتها.",
        "دفترة (Daftra): إصدار الفواتير الضريبية.",
        "Vercel وSupabase: استضافة المنصة وقاعدة البيانات.",
        "المستشار الذي تحجز معه: يرى اسمك وتفاصيل حجزك وما تشاركه معه في الحجز والمحادثة.",
        "الجهات الرسمية المختصة إذا طلبت البيانات وفق الأنظمة المعمول بها في المملكة العربية السعودية.",
        "قد تُعالج بعض هذه الخدمات البيانات خارج المملكة العربية السعودية.",
      ],
    },
    {
      title: "ملفات الارتباط والقياس والإعلانات في الموقع",
      points: [
        "نستخدم في الموقع ملفات ارتباط ضرورية لتسجيل الدخول وعمل الصفحات.",
        "نستخدم في الموقع أيضًا أدوات قياس وإعلان من Google وMicrosoft Clarity وMeta وSnapchat وTikTok وX، وقد تصلها معلومات عن زيارتك مثل الصفحات التي فتحتها ونوع جهازك وإتمام الحجز.",
        "لا تعمل هذه الأدوات في صفحة متابعة قضية الترافع ولا في صفحة مساعد شاورني المستقلة، ولا يستخدمها التطبيق.",
        "يمكنك حذف ملفات الارتباط أو منعها من إعدادات متصفحك.",
      ],
    },
    {
      title: "مدة الاحتفاظ بالبيانات وحمايتها",
      points: [
        "تُنقل بياناتك مشفّرة (HTTPS)، ويقتصر الوصول إليها على من يحتاجها لتقديم الخدمة.",
        "بيانات الحساب: ما دام حسابك قائمًا.",
        "محادثات مساعد شاورني المحفوظة في صفحته المستقلة: 90 يومًا من آخر رسالة للمسجّلين و30 يومًا للزوار، ويمكنك حذفها قبل ذلك.",
        "سجلات المعاملات والفواتير لدينا (الطلبات والمدفوعات والمبالغ المستردة والفواتير): نحتفظ بها بعد حذف الحساب وفق ما تتطلبه الأنظمة، دون بيانات تعرّف بك كاسمك ورقم جوالك وبريدك الإلكتروني.",
        "محادثات الجلسات: يبقى نص الرسائل والملفات بعد حذف الحساب دون اسم حسابك، وقد يتضمن ما كتبته بنفسك فيها.",
        "الوثائق التي يلزم نظامًا أن تحمل اسم صاحبها، وهي الاتفاقيات الموقّعة والفواتير الضريبية الصادرة عبر نظام الفوترة، ومعها محادثات الدعم: المدة التي تتطلبها الأنظمة، حتى بعد حذف الحساب.",
        "قائمة منع الاحتيال وإساءة الاستخدام: مرتبطة برقم الجوال، ويبقى الرقم المدرج فيها محفوظًا حتى بعد حذف الحساب.",
      ],
    },
    {
      title: "حذف حسابك وحقوقك",
      points: [
        "يمكنك حذف حسابك من إعدادات الحساب في التطبيق أو من صفحة حذف الحساب في الموقع، دون الحاجة إلى التطبيق، برمز تحقق يصل إلى جوالك.",
        "عند الحذف يُغلق الحساب فورًا، ويُمسح اسمك ورقم جوالك وبريدك الإلكتروني وكلمة مرورك ويحل محلها \"مستخدم محذوف\"، وتُحذف مفضلتك وإعجاباتك، ولا يمكن الدخول إلى الحساب بعد ذلك.",
        "نحتفظ بسجلات المعاملات والفواتير وفق ما تتطلبه الأنظمة، دون بيانات تعرّف بك، وتبقى تقييماتك باسم \"مستخدم محذوف\". وما يُستثنى من ذلك موضح في الفقرة السابقة.",
        "إذا كانت لديك جلسة مدفوعة قادمة أو رصيد في المحفظة أو طلب استرداد قيد المعالجة فيلزم إنهاء ذلك أولًا.",
        "يطلب المستشار إغلاق حسابه من التطبيق أو عبر الدعم بعد انتهاء جلساته القادمة، فيُخفى ملفه فورًا، ويُغلق الحساب بعد تسوية مستحقاته.",
        "يمكنك طلب الاطلاع على بياناتك أو تصحيحها، أو طلب حذف بيانات حجز أجريته كزائر، بالتواصل معنا.",
        "يمكنك إيقاف الإشعارات من إعدادات جهازك.",
      ],
      links: [{ label: "صفحة حذف الحساب", href: DELETE_PATH }],
    },
    {
      title: "الفئة العمرية",
      points: ["المنصة مخصصة لمن بلغوا 18 عامًا فأكثر."],
    },
    {
      title: "تحديث السياسة",
      points: ["قد نحدّث هذه السياسة من وقت لآخر، ونعرض تاريخ آخر تحديث في أعلاها."],
    },
    {
      title: "تواصل معنا",
      points: [
        "لأي استفسار عن بياناتك أو هذه السياسة: مكتب مشاورة للخدمات التجارية (شاورني)، الرياض، المملكة العربية السعودية.",
        "واتساب: 0554117879",
      ],
      links: [
        { label: "راسلنا عبر واتساب", href: WHATSAPP },
        { label: "صفحة تواصل معنا", href: CONTACT_PATH },
      ],
    },
  ],
};

export const PRIVACY_EN: PrivacyPolicy = {
  title: "Privacy Policy",
  updated: "Last updated: 1 January 2027",
  intro:
    "This policy explains how Shwerni, operated by Mushawarah Office for Commercial Services (مكتب مشاورة للخدمات التجارية), collects, uses, shares and protects your data when you use the website or the app.",
  sections: [
    {
      title: "Data we collect",
      points: [
        "Account data: your name and mobile number, and your email if you provide one.",
        "Booking and order data: the consultant, appointment, session length, payment method, payment history and wallet, whether you book with an account or as a guest.",
        "What you write or upload: the consultation text when booking, chat messages and files shared with the consultant, legal pleading documents and scale results. This may include information about your mental health, family or legal situation.",
        "Your conversations with the Shwerni assistant and our support team.",
        "Reports you send about a chat or a message, and the people you block.",
        "For consultants: profile photo, CV, certificates, professional details and bank account details for payouts.",
        "Device and connection data: the app's notification and call tokens, IP address, and device or browser type.",
        "Website usage data collected by the cookies, measurement and advertising tools described below.",
        "We do not collect your precise location or your device's contacts.",
      ],
    },
    {
      title: "Why we use your data",
      points: [
        "To create your account, sign you in and verify your mobile number.",
        "To book and run sessions, and send confirmations, reminders and notifications.",
        "To process payments, refunds and invoices, and manage your wallet.",
        "To connect you with your consultant through chat and sessions.",
        "To answer your questions through the assistant and our support team.",
        "To protect the platform and its users, review reports, and prevent abuse and the exchange of outside contact details in chat.",
        "To measure and improve the website and our advertising campaigns.",
        "To meet legal and accounting requirements.",
      ],
    },
    {
      title: "Audio and video sessions",
      points: ["Sessions take place live between you and the consultant. We do not record or keep the audio or video."],
    },
    {
      title: "Who we share your data with",
      points: [
        "We do not sell your data. We share only what is needed with these service providers:",
        "Moyasar and Tabby: payments and instalments. You enter your card details with the payment gateway and we do not keep them.",
        "LiveKit and Google Meet: the connection during sessions.",
        "Expo, Google Firebase and Apple: delivering the app's notifications and calls to your device.",
        "WhatsApp (Meta): verification codes, confirmations, reminders and support messages.",
        "UploadThing: storing files and images uploaded to the platform.",
        "OpenAI: answering your messages to the Shwerni assistant, and checking chat messages for outside contact details. It receives the text of these messages, and may receive your account name with assistant messages. The assistant is not psychological, medical or legal advice and is not for emergencies.",
        "Telegram: alerting Shwerni's internal team to orders and reports so they can follow up.",
        "Daftra: issuing tax invoices.",
        "Vercel and Supabase: hosting the platform and its database.",
        "The consultant you book with: sees your name, your booking details and what you share in the booking and chat.",
        "Competent authorities, when they request data under the laws of the Kingdom of Saudi Arabia.",
        "Some of these services may process data outside Saudi Arabia.",
      ],
    },
    {
      title: "Cookies, measurement and advertising on the website",
      points: [
        "The website uses cookies that are needed for signing in and for pages to work.",
        "The website also uses measurement and advertising tools from Google, Microsoft Clarity, Meta, Snapchat, TikTok and X. They may receive information about your visit, such as pages opened, device type and completed bookings.",
        "These tools do not run on the pleading case page or the standalone Shwerni assistant page, and the app does not use them.",
        "You can delete or block cookies in your browser settings.",
      ],
    },
    {
      title: "How long we keep data, and how we protect it",
      points: [
        "Your data is encrypted in transit (HTTPS), and access is limited to those who need it to provide the service.",
        "Account data: for as long as your account is open.",
        "Assistant conversations saved on its standalone page: 90 days after the last message for signed-in users and 30 days for guests. You can delete them sooner.",
        "Our transaction and invoice records (orders, payments, refunds and invoices): kept after account deletion as required by law, without personal identifying information such as your name, mobile number and email.",
        "Session chats: the messages and files remain after account deletion without your account name, and may include what you wrote in them yourself.",
        "Documents that must by law carry their holder's name, namely signed agreements and tax invoices issued through our invoicing system, along with support conversations: for as long as the law requires, even after account deletion.",
        "The fraud and abuse prevention list: linked to a mobile number, which stays on the list even after account deletion.",
      ],
    },
    {
      title: "Deleting your account, and your rights",
      points: [
        "You can delete your account from the app's account settings, or from the account deletion page on the website without the app, using a code sent to your mobile.",
        "On deletion the account closes immediately. Your name, mobile number, email and password are erased and replaced with \"deleted user\", your favorites and likes are removed, and the account can no longer be signed in to.",
        "We keep transaction and invoice records as required by law, without personal identifying information, and your reviews remain under \"deleted user\". The exceptions are described in the previous section.",
        "An upcoming paid session, a wallet balance or a refund in progress must be settled first.",
        "Consultants ask to close their account in the app or through support once their upcoming sessions are over. The profile is hidden immediately, and the account closes after their dues are settled.",
        "You can contact us to ask for a copy of your data, to correct it, or to delete the details of a booking you made as a guest.",
        "You can turn off notifications in your device settings.",
      ],
      links: [{ label: "Account deletion page", href: DELETE_PATH }],
    },
    {
      title: "Age",
      points: ["The platform is for people aged 18 and over."],
    },
    {
      title: "Changes to this policy",
      points: ["We may update this policy from time to time. The date of the last update is shown at the top."],
    },
    {
      title: "Contact us",
      points: [
        "For any question about your data or this policy: Mushawarah Office for Commercial Services (Shwerni), Riyadh, Saudi Arabia.",
        "WhatsApp: +966 55 411 7879",
      ],
      links: [
        { label: "Message us on WhatsApp", href: WHATSAPP },
        { label: "Contact page", href: CONTACT_PATH },
      ],
    },
  ],
};
