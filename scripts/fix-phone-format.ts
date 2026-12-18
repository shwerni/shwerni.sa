// one-off (website backlog #27): the app's phone change (better-auth's updatePhoneNumber from older
// app builds, and POST /api/mobile/account/profile/phone before its fix) stored User.phone as
// 05XXXXXXXX, while sign-in looks it up as 9665XXXXXXXX, so those accounts can't sign in. this
// rewrites those phones to the sign-in format, nothing else.
//
// usage: npx tsx scripts/fix-phone-format.ts                 dry run (default): reads only, prints
//                                                            the count, the fixes and the conflicts
//        npx tsx scripts/fix-phone-format.ts --apply         writes the fixes without a conflict
//        add --show-phones to print full numbers (masked by default)
//
// it runs against the DATABASE_URL it's given (lib/database/db.ts loads .env, which never
// overrides a variable already set): DATABASE_URL="<database url>" npx tsx scripts/fix-phone-format.ts
//
// - only User.phone values that are exactly 05 and 8 digits; other countries' numbers and every
//   other column are never touched (phoneVerified, mobilePhoneVerified, phoneChangedAt stay: it's
//   the same number, already verified in the other format)
// - a conflict (the normalized number already belongs to another account) is listed and skipped
// - each write is conditional (the same id and the same 05… phone), so a phone changed since the
//   read is skipped; a unique-constraint error at write time is reported as a conflict

// prisma db
import { prismaAll as prisma } from "@/lib/database/db";

// utils
import { maskPhone } from "@/utils/phone";

// plan
import { planPhoneFixes, targetPhones, type PhoneConflict } from "./fix-phone-format-plan";

const APPLY = process.argv.includes("--apply");
const SHOW = process.argv.includes("--show-phones");

const shown = (phone: string) => (SHOW ? phone : maskPhone(phone));
const isUniqueError = (error: unknown) => (error as { code?: string })?.code === "P2002";

async function main() {
  console.log(`mode: ${APPLY ? "APPLY (writes)" : "dry run (read-only)"}`);

  const rows = (
    await prisma.user.findMany({
      where: { phone: { startsWith: "05" } },
      select: { id: true, phone: true },
      orderBy: { created_at: "asc" },
    })
  ).flatMap((row) => (row.phone ? [{ id: row.id, phone: row.phone }] : []));

  const targets = targetPhones(rows);
  const owners = targets.length
    ? (
        await prisma.user.findMany({
          where: { phone: { in: targets } },
          select: { id: true, phone: true },
        })
      ).flatMap((row) => (row.phone ? [{ id: row.id, phone: row.phone }] : []))
    : [];

  const plan = planPhoneFixes(rows, owners);

  console.log(`accounts with a phone starting 05: ${rows.length}`);
  console.log(`to fix: ${plan.fixes.length} | conflicts: ${plan.conflicts.length} | skipped (not a saudi mobile): ${plan.skipped.length}`);

  const printConflicts = (conflicts: PhoneConflict[]) =>
    conflicts.forEach((c) =>
      console.log(`  conflict: user ${c.id} ${shown(c.from)} → ${shown(c.to)} already belongs to user ${c.ownerId}`),
    );

  plan.fixes.forEach((f) => console.log(`  fix: user ${f.id} ${shown(f.from)} → ${shown(f.to)}`));
  printConflicts(plan.conflicts);
  plan.skipped.forEach((s) => console.log(`  skipped: user ${s.id} ${shown(s.phone)}`));

  if (!APPLY) {
    console.log("\ndry run: nothing changed. run with --apply to write the fixes without a conflict.");
    return;
  }

  let fixed = 0;
  const changedSince: string[] = [];
  const lateConflicts: PhoneConflict[] = [];

  for (const fix of plan.fixes) {
    try {
      const { count } = await prisma.user.updateMany({
        where: { id: fix.id, phone: fix.from },
        data: { phone: fix.to },
      });
      if (count === 1) fixed++;
      else changedSince.push(fix.id);
    } catch (error) {
      if (!isUniqueError(error)) throw error;
      const owner = await prisma.user.findUnique({ where: { phone: fix.to }, select: { id: true } });
      lateConflicts.push({ ...fix, ownerId: owner?.id ?? "unknown" });
    }
  }

  console.log(`\ndone: ${fixed} of ${plan.fixes.length} fixed`);
  changedSince.forEach((id) => console.log(`  not written (the phone changed since the read): user ${id}`));
  if (lateConflicts.length) {
    console.log(`conflicts found while writing: ${lateConflicts.length}`);
    printConflicts(lateConflicts);
  }
  if (plan.conflicts.length || lateConflicts.length) {
    console.log("\nthe conflicts above were left as they are: decide each one by hand.");
  }
}

main()
  .catch((err) => {
    console.error("error:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
