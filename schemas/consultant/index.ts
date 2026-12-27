// packages
import { z } from "zod";

// consultant's coupon create schema 
export const couponConsultantSchema = z.object({
    code: z.string().length(6, "الرمز يجب أن يكون مكوناً من ٦ أحرف"),
    discount: z
        .number()
        .min(1, "الخصم يجب أن يكون أكثر من 0")
        .max(50, "الخصم الأقصى المسموح به هو 50%"),
    limits: z.number().min(1).positive(),
    starts_at: z.date().optional().nullable(),
    expires_at: z.date().optional().nullable(),
});

// the server's coupon rules (the consultant coupon action; later the agent's coupon tool): the
// form's rules, plus a limit of 0 for "استخدام بدون حدود" (unlimited: createConsultantsCoupon stores
// null). no end date ("بدون تاريخ انتهاء") is a null expires_at, which the form's rules allow
export const consultantCouponRules = couponConsultantSchema.extend({
    limits: z.union([z.literal(0), couponConsultantSchema.shape.limits]),
});