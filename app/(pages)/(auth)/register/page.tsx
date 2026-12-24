// React & Next
import { Metadata } from "next";

// components
import Register from "@/components/auth/register";

// utils
import { safeCallbackUrl } from "@/utils/callback-url";

// meta data seo
export const metadata: Metadata = {
  title: "شاورني - إنشاء حساب",
  description: "shwerni authentication Register - شاورني امان انشاء الحساب",
};

// props
interface Props {
  searchParams: Promise<{ callbackUrl?: string }>;
}

// signin page
export default async function Page({ searchParams }: Props) {
  // where to go back after the sign-up's otp and login (only an allow-listed path is kept)
  const callbackUrl = safeCallbackUrl((await searchParams).callbackUrl) ?? undefined;

  return <Register callbackUrl={callbackUrl} />;
}
