import "server-only";
// React & Next
import { redirect } from "next/navigation";

// prisma tyeps
import { UserRole } from "@/lib/generated/prisma/enums";

// database data
import { createUser, getUserByPhone } from "@/data/user";
import { generateVerificationToken } from "@/data/verificationTokens";
import { CheckIsBlocked } from "@/data/blocked";

// lib
import { hashWebsitePassword } from "@/lib/auth/password";

// utils
import { withCallbackUrl } from "@/utils/callback-url";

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
    // if success then push data to database
    await createUser(role, username, email, phone, hashedPassword);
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
