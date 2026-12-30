-- package next-session notice (2026-12-30): one nullable column on meetings, and every session
-- already done marked as handled, so no client is messaged for an old session at launch
--
-- how it runs (CLAUDE.md: only Ziad applies schema changes, with prisma db push; no migrations):
--   1. `npx prisma db push` from this repo adds the column (part A below is what it runs). it's
--      nullable, so existing rows and the other two codebases sharing the database keep working
--   2. run part B once in the supabase sql editor, right after the push and right before the deploy:
--      a session marked done between B and the deploy is notified at launch (it's a new one)
--   3. only then deploy the code that uses the column: once the generated client knows it, every
--      meeting query without a `select` reads it, and fails until it exists
--   4. and only once package_next_session_v1 is APPROVED in meta: a refused send is retried for
--      2 hours after the session was marked done, then given up

-- ---------- A. what `prisma db push` runs (for review; don't run it by hand) ----------

ALTER TABLE "meetings" ADD COLUMN "nextSessionNoticeAt" TIMESTAMP(3);

-- ---------- B. backfill: every session already done is handled (run once, after the push) ----------
-- the cron notifies only done sessions whose "nextSessionNoticeAt" is null. the IS NULL keeps a
-- value that is already set, so running it twice changes nothing

BEGIN;

UPDATE "meetings"
SET "nextSessionNoticeAt" = NOW()
WHERE "done" = true
  AND "nextSessionNoticeAt" IS NULL;

COMMIT;
