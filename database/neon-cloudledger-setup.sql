-- CloudLedger: Neon Data API + Managed Better Auth
-- Run this in Neon SQL Editor AFTER enabling Data API with "Use Neon Auth".
CREATE TABLE IF NOT EXISTS public.cloudledger_ledger (
  user_id text PRIMARY KEY DEFAULT (auth.user_id()),
  ledger jsonb NOT NULL DEFAULT '{"ver":1,"opening":0,"records":[]}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cloudledger_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cloudledger_ledger_owner ON public.cloudledger_ledger;
CREATE POLICY cloudledger_ledger_owner
ON public.cloudledger_ledger
FOR ALL
TO authenticated
USING (auth.user_id() = user_id)
WITH CHECK (auth.user_id() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cloudledger_ledger TO authenticated;
