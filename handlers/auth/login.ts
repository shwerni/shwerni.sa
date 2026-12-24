import "server-only";
// React & Next
import { redirect } from "next/navigation";

// next auth
import { signIn } from "@/auth";
import { AuthError } from "next-auth";

// utils
import { phoneNumber } from "@/utils";

// utils
import { safeCallbackUrl, withCallbackUrl } from "@/utils/callback-url";

// prisma data
import { getUserLogin } from "@/data/user";
import { generateVerificationToken } from "@/data/verificationTokens";

// prisma types
import { UserRole } from "@/lib/generated/prisma/client";
import { CheckIsBlocked } from "@/data/blocked";

export const login = async (
  phone: string,
  password: string,
  administrator: boolean = false,
  // where to go back after the login (the consultant's meeting or chat); only an allow-listed
  // path on this site is used, anything else keeps the role redirect
  callbackUrl?: string,
) => {
  // validate
  if (!phone || !password)
    // will not reach this so no need but keep fo unsuring
    return { state: false, message: "برجاء ادخال جميع البيانات" };

  // check if blocked
  const isBLocked = await CheckIsBlocked(phone);

  // vakidate
  if (isBLocked) return { state: false, message: "هذا الحساب محظور" };

  // get user by phone
  const userExist = await getUserLogin(phoneNumber(phone), administrator);

  // if user or phone not exist
  if (!userExist || !userExist.phone || !userExist.password)
    return { state: false, message: "لا يوجد حساب بهذا الرقم" };

  // if token not verifyed
  if (!userExist.phoneVerified) {
    // generate one
    const verificationToken = await generateVerificationToken(userExist.phone);

    // if not exist
    if (!verificationToken)
      return {
        state: false,
        message: "حدث حطأ ما",
      };

    // signin and redirect to reverify (the callback carried to the login after the code)
    redirect(withCallbackUrl(`/verify-otp?token=${verificationToken.token}`, callbackUrl));
  }

  try {
    // if success signin & phone already verifed
    await signIn("credentials", {
      phone,
      password,
      redirectTo:
        safeCallbackUrl(callbackUrl) ??
        (userExist?.role === UserRole.ADMIN
          ? "/zadmin"
          : userExist?.role === UserRole.OWNER
            ? "/dashboard"
            : userExist?.role === UserRole.CENTER
              ? "/center"
              : "/"),
      // redirectTo: LogInRedirect,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      switch (error.type) {
        case "CredentialsSignin":
          return {
            state: false,
            message: "اسم المستخدم او كلمة المرور غير متطابقين",
          };
        default:
          return {
            state: false,
            message: "اسم المستخدم او كلمة المرور غير متطابقين",
          };
      }
    }
    throw error;
  }
};
