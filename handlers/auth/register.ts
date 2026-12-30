import "server-only";
// React & Next
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

// prisma tyeps
import { UserRole } from "@/lib/generated/prisma/enums";

// database data
import { createUser, getUserByPhone } from "@/data/user";
import { generateVerificationToken } from "@/data/verificationTokens";
import { CheckIsBlocked } from "@/data/blocked";

// lib
import { hashWebsitePassword } from "@/lib/auth/password";

// constants
import { SIGN_UP_COOKIE, SIGN_UP_COOKIE_MAX_AGE } from "@/constants/data-layer";

// utils
import { withCallbackUrl } from "@/utils/callback-url";

// marketing: the gtm sign_up event, pushed once by the otp page this action redirects to
// (components/clients/marketing/sign-up-event.tsx). never throws: the sign-up goes on as before
async function markSignUp() {
  try {
    (await cookies()).set(SIGN_UP_COOKIE, "1", {
      maxAge: SIGN_UP_COOKIE_MAX_AGE,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  } catch {
    // nothing to do
  }
}

export const register = async (
  role: UserRole,
  username: string,
  email: string | undefined,
  phone: string,
  password: string,
  // where to go back after the otp and the login; only an allow-listed path is carried
  callbackUrl?: string,
) => {
  // bcrypt hasing (saved trimmed)
  const hashedPassword = await hashWebsitePassword(password);

  // prisma if phone exist
  const phoneExist = await getUserByPhone(phone);

  // phone exist
  if (phoneExist) return { state: false, message: "رقم الهاتف موجود بالفعل" };

  // check if blocked
  const isBLocked = await CheckIsBlocked(phone);

  // vakidate
  if (isBLocked) return { state: false, message: "هذا الحساب محظور" };

  try {
    // if success then push data to database (a new account → the sign_up event)
    if (await createUser(role, username, email, phone, hashedPassword))
      await markSignUp();
  } catch {
    return {
      state: false,
      message: "حدث حطأ ما",
    };
  }
  // generate verification token
  const verificationToken = await generateVerificationToken(phone);

  // if not exist
  if (!verificationToken)
    return {
      state: false,
      message: "حدث حطأ ما",
    };

  // redirect to otp verify page
  redirect(withCallbackUrl(`/verify-otp?token=${verificationToken.token}`, callbackUrl));
};
