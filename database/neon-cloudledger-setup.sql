-- CloudLedger: Neon Data API + Managed Better Auth
-- Run this entire script once in the Neon SQL Editor.
-- Data API and Neon Auth must already be enabled for this branch.

CREATE TABLE IF NOT EXISTS public.cloudledger_ledger (
  user_id text PRIMARY KEY,
  ledger jsonb NOT NULL DEFAULT '{"ver":1,"opening":0,"records":[]}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Also normalize a table created by an earlier version of this setup script.
ALTER TABLE public.cloudledger_ledger ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE public.cloudledger_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cloudledger_ledger_owner ON public.cloudledger_ledger;
CREATE POLICY cloudledger_ledger_owner
ON public.cloudledger_ledger
FOR ALL
TO authenticated
USING (auth.user_id() = user_id)
WITH CHECK (auth.user_id() = user_id);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cloudledger_ledger TO authenticated;
