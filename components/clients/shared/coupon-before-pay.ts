// actions
import { applyCoupon, type CouponPreviewBooking } from "@/actions/site";

// utils
import { normalizeCouponCode } from "@/utils/coupon";

// the coupon section when the client presses pay
export interface CouponAtPay {
  // the section is on (the checkbox, or a center booking's coupon input while coupons are allowed)
  hasCoupon?: boolean;
  // what the input holds, or the server's code once applied
  couponCode?: string | null;
  // set only once the code was applied (the invoice shows it)
  couponPercent?: number | null;
}

export type CouponBeforePay =
  // no code to send: pay at the price shown
  | { state: "none" }
  // applied (now, or with the apply button before): pay with it
  | { state: "applied"; code: string; percent: number; justApplied: boolean }
  // refused: its own message goes on the coupon field, and pay stops
  | { state: "refused"; message: string };

/**
 * the booking forms' pay button with a coupon code typed but not applied: it is applied first,
 * with the apply button's action (applyCoupon, the same check Pay runs), instead of being dropped
 * @param coupon the coupon section as it is when pay is pressed
 * @param booking the booking the coupon applies to (as the apply button sends it)
 */
export async function couponBeforePay(
  coupon: CouponAtPay,
  booking: CouponPreviewBooking,
): Promise<CouponBeforePay> {
  const code = coupon.hasCoupon ? normalizeCouponCode(coupon.couponCode ?? "") : "";
  if (!code) return { state: "none" };

  // applied with the button: the invoice already shows it
  if (coupon.couponPercent)
    return { state: "applied", code, percent: coupon.couponPercent, justApplied: false };

  const response = await applyCoupon(code, booking);
  if (response.state && response.discount)
    return { state: "applied", code: response.code, percent: response.discount, justApplied: true };
  return { state: "refused", message: response.message };
}
