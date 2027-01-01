import "server-only";
// prisma db

// packages
import { z } from "zod";

// prisma types
import {
  ApprovalState,
  ConsultantState,
  GenderPreference,
} from "@/lib/generated/prisma/enums";

// schemas
import { ConsultantSchema } from "@/schemas";

// prisma data
import { CheckIsBlocked } from "@/data/blocked";
import { getOwnerbyAuthor } from "@/data/consultant";
import { getTaxCommission } from "@/data/admin/settings/finance";
import { getPricingSettings } from "@/data/admin/settings/pricing";
import { getStoredBank, saveConsultantBank, type CheckedBank } from "@/data/consultant-bank";
import { consultantPriceData } from "@/data/consultant-prices";
import { isClosingConsultant } from "@/data/consultant-closure";

// constants
import { CLOSURE_REQUESTED } from "@/constants/account";

// utils
import {
  checkPrices,
  effectiveDurations,
  firstPriceError,
  minimumFor,
  readCosts,
} from "@/utils/pricing";
import { readBankRequest, type BankInput } from "@/utils/bank-account";
import { purgeConsultantPricing } from "@/lib/cache/consultant-pricing";

// lib
import prisma from "@/lib/database/db";
import { aiAcceptOwners } from "@/lib/api/ai/ai";
import { sendReviewerNotification } from "@/lib/api/telegram/templates/owner";

// save or create owner profile + bank account. keepStatus: an edit leaves the consultant's own
// visibility switch (status) as it is, instead of turning it back on (the mobile PATCH only).
// bankRequired: no save without valid bank details, the english name included (the website only)
const saveConsultantProfile = async (
  { keepStatus, bankRequired }: { keepStatus: boolean; bankRequired: boolean },
  author: string,
  phone: string,
  data: z.infer<typeof ConsultantSchema>,
  image: string,
  cv: string,
  edu: string,
  cert: string,
  nabout: string,
  nexperiences: string[],
  neducation: string[],
  preference: GenderPreference,
  ndate: string,
  bank: BankInput | null,
) => {
  // validate profile
  const validatedFields = ConsultantSchema.safeParse(data);
  if (!validatedFields.success)
    return { state: false, message: "بيانات خاطئة" };
  const profile = validatedFields.data;

  // check if blocked
  const isBLocked = await CheckIsBlocked(phone);
  if (isBLocked) return { state: false, message: "هذا الحساب محظور" };

  // get commisson and tax
  const taxCommission = await getTaxCommission();

  // try
  try {
    // get consultant if exist
    const consultant = await getOwnerbyAuthor(author);

    // a closure was asked: the profile stays hidden, no edit can publish it again
    if (consultant && (await isClosingConsultant(consultant.cid)))
      return { state: false, message: CLOSURE_REQUESTED };

    // validate bank; bankCode is derived here, never sent by the client. the website needs the
    // whole section valid on every save; the app's is checked only when it changes the stored
    // account. bankData null (the app only): nothing was sent, or nothing changed
    let bankData: CheckedBank | null = null;
    if (bankRequired || bank !== null) {
      const stored = consultant ? await getStoredBank(consultant.cid) : null;
      const checked = readBankRequest(bank, { stored, required: bankRequired });
      if (!checked.ok) return { state: false, message: checked.message };
      if (checked.kind !== "unchanged") bankData = checked;
    }

    // prices: the consultant's own lengths (their override from the database, never the client's)
    // against the cached settings. a new or changed price must meet its minimum; a stored price
    // below it that wasn't changed is kept. lengths outside the set are ignored
    const settings = await getPricingSettings();
    const fields = effectiveDurations(settings, consultant?.durations);
    const prices = checkPrices(
      settings,
      fields,
      profile.costs,
      consultant ? readCosts(consultant) : null,
    );
    if (!prices.ok) return { state: false, message: firstPriceError(prices.errors) };

    // if not exist: create consultant + bank account together
    if (!consultant) {
      const newBank = bankData;
      if (!newBank) return { state: false, message: "يرجى إدخال بيانات الحساب البنكي" };

      const newOwner = await prisma.$transaction(async (tx) => {
        const created = await tx.consultant.create({
          data: {
            status: true,
            statusA: ConsultantState.HOLD,
            phone: phone,
            name: profile.name,
            userId: author,
            title: profile.title,
            gender: profile.gender,
            category: profile.category,
            image,
            cv,
            edu,
            cert,
            // the columns are not null: a length outside his set gets its catalog minimum (not
            // bookable, not shown); the costs json holds only his own prices
            cost30: minimumFor(settings, 30) ?? 0,
            cost45: minimumFor(settings, 45) ?? 0,
            cost60: minimumFor(settings, 60) ?? 0,
            ...consultantPriceData(null, prices.costs),
            commission: taxCommission?.commission,
            nabout,
            nexperiences,
            neducation,
            preference,
            seniority: new Date(ndate),
          },
        });

        await saveConsultantBank(tx, created.cid, newBank);

        return created;
      });

      // the cached reads that show his prices
      purgeConsultantPricing(newOwner.cid, newOwner.centerId);

      // send notifications
      await sendReviewerNotification(newOwner);

      // return
      return {
        consultant: newOwner,
        state: true,
        message: "تم انشاء الاعلان بنجاح",
      };
    }

    // qualified (bank changes do not affect review)
    const qualified =
      consultant.approved === ApprovalState.APPROVED &&
      consultant.name === profile.name;

    // check ai
    const acceptAi =
      qualified &&
      (await aiAcceptOwners(
        profile.nabout || "",
        profile.neducation.join("."),
        profile.nexperiences.join("."),
      ));

    // accept
    const accept = acceptAi && qualified;

    // update owner + upsert bank account together
    const sdata = await prisma.$transaction(async (tx) => {
      const updated = await tx.consultant.update({
        where: {
          userId: author,
        },
        data: {
          // undefined leaves the column unchanged
          status: keepStatus ? undefined : true,
          statusA: accept ? ConsultantState.PUBLISHED : ConsultantState.HOLD,
          phone: phone,
          name: profile.name,
          title: profile.title,
          gender: profile.gender,
          pendingImage: image && image !== consultant.image ? image : null,
          cv,
          edu,
          cert,
          category: profile.category,
          // costs json + the cost30/45/60 columns of the lengths saved (never durations)
          ...consultantPriceData(consultant.costs, prices.costs),
          adminNote: "",
          nabout,
          nexperiences,
          neducation,
          preference,
          seniority: new Date(ndate),
        },
      });

      if (bankData) await saveConsultantBank(tx, updated.cid, bankData);

      return updated;
    });

    // the cached reads that show his prices
    purgeConsultantPricing(sdata.cid, sdata.centerId);

    // return
    return {
      consultant: sdata,
      state: true,
      message: "تم حفظ البيانات بنجاح",
    };
  } catch {
    return {
      state: false,
      message: "حدث حطأ ما برجاء المحاولة مرة اخري",
    };
  }
};

// saveConsultant's arguments: the profile handler's, without the options
type SaveConsultantArgs =
  Parameters<typeof saveConsultantProfile> extends [unknown, ...infer Rest]
    ? Rest
    : never;

// the website's save (actions/consultant.ts): an edit turns the profile visible again (status: true)
export const saveConsultant = (...args: SaveConsultantArgs) =>
  saveConsultantProfile({ keepStatus: false, bankRequired: true }, ...args);

// the mobile POST /owner/profile: creates the profile. the app can't send the english name yet
export const createConsultantFromApp = (...args: SaveConsultantArgs) =>
  saveConsultantProfile({ keepStatus: false, bankRequired: false }, ...args);

// the mobile PATCH /owner/profile: an edit keeps the visibility switch as the consultant left it
export const saveConsultantKeepVisibility = (...args: SaveConsultantArgs) =>
  saveConsultantProfile({ keepStatus: true, bankRequired: false }, ...args);

// toggle profile visibility user
export const ownerVisibility = async (author: string, state: boolean) => {
  // try
  try {
    // get consultant if exist
    const consultant = await getOwnerbyAuthor(author);

    // if not exist
    if (!consultant)
      return {
        state: false,
        message: "حدث حطأ ما برجاء المحاولة مرة اخري",
      };

    // a closure was asked: the profile stays hidden
    if (state && (await isClosingConsultant(consultant.cid)))
      return { state: false, message: CLOSURE_REQUESTED };

    // update current owner
    await prisma.consultant.update({
      where: {
        userId: author,
      },
      data: {
        status: state,
      },
    });

    // return
    return {
      state: true,
      message: `تم تغيير حالة الاعلان الي ${state ? "نشط" : "معطل"}`,
    };
  } catch {
    return {
      state: false,
      message: "حدث حطأ ما برجاء المحاولة مرة اخري",
    };
  }
};
