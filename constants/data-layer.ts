// the gtm sign_up event: the register action sets this cookie once the server has created the
// account (it redirects to the otp page, so the form never sees the result), and the otp page
// pushes the event once and deletes it. it holds "1" only, no user data
export const SIGN_UP_COOKIE = "shwerni_sign_up";

// how long a sign-up waits for its otp page (seconds)
export const SIGN_UP_COOKIE_MAX_AGE = 10 * 60;

// the purchase event's first guard, per order, in localStorage (the server claim is the real one)
export const purchaseEventKey = (oid: number) => `shwerni:purchase:${oid}`;
