"use client";
// React & Next
import { useEffect } from "react";

// constants
import { SIGN_UP_COOKIE } from "@/constants/data-layer";

// utils
import { pushDataLayer } from "@/utils/data-layer";

// the gtm sign_up event, on the otp page after a sign-up. renders nothing. pushed only when the
// register action set its cookie (the server created the account), then the cookie is deleted so
// it goes out once. no user data
export function SignUpEvent() {
  useEffect(() => {
    try {
      const set = document.cookie
        .split(";")
        .some((c) => c.trim() === `${SIGN_UP_COOKIE}=1`);
      if (!set) return;
      document.cookie = `${SIGN_UP_COOKIE}=; Max-Age=0; path=/`;
      pushDataLayer({ event: "sign_up" });
    } catch {
      // tracking never breaks the page
    }
  }, []);

  return null;
}
