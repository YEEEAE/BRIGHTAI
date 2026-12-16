BEGIN;
-- One Groq account per installation. No default limits and no implicit reset.
-- Before activation reconcile the existing month, day and unresolved reservations.
CREATE TABLE IF NOT EXISTS public.aigas_groq_account (
  singleton boolean PRIMARY KEY CHECK(singleton),
  daily_usd numeric NOT NULL CHECK(daily_usd>0),
  monthly_usd numeric NOT NULL CHECK(monthly_usd>0),
  concurrency integer NOT NULL CHECK(concurrency>0),
  failures integer NOT NULL DEFAULT 0,
  open_until timestamptz,
  enabled boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS public.aigas_groq_usage (
  reservation uuid PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  reserved_usd numeric NOT NULL CHECK(reserved_usd>=0),
  estimated_usd numeric CHECK(estimated_usd BETWEEN 0 AND reserved_usd),
  input_tokens integer CHECK(input_tokens>=0),
  output_tokens integer CHECK(output_tokens>=0),
  outcome text NOT NULL CHECK(outcome IN ('RESERVED','SUCCESS','FAILED')),
  metadata jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS aigas_groq_usage_time ON public.aigas_groq_usage(started_at);
CREATE INDEX IF NOT EXISTS aigas_groq_usage_pending ON public.aigas_groq_usage(reservation) WHERE finished_at IS NULL;
ALTER TABLE public.aigas_groq_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_groq_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_groq_account,public.aigas_groq_usage FROM PUBLIC,aigas_runtime;

CREATE OR REPLACE FUNCTION public.aigas_groq_reserve(r uuid, amount numeric, daily numeric, monthly numeric, slots integer, details jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  account public.aigas_groq_account;
  stamp timestamptz;
  day_cost numeric;
  month_cost numeric;
BEGIN
  SELECT * INTO account FROM public.aigas_groq_account WHERE singleton AND enabled FOR UPDATE;
  IF NOT FOUND OR amount IS NULL OR amount<0 OR daily IS NULL OR monthly IS NULL OR slots IS NULL
    THEN RETURN 'BUDGET_STORE_UNAVAILABLE'; END IF;
  stamp := clock_timestamp();
  IF account.open_until>stamp THEN RETURN 'GROQ_CIRCUIT_OPEN'; END IF;
  IF (SELECT count(*) FROM public.aigas_groq_usage WHERE finished_at IS NULL)>=least(slots,account.concurrency)
    THEN RETURN 'GROQ_CONCURRENCY_LIMIT'; END IF;
  SELECT coalesce(sum(coalesce(estimated_usd,reserved_usd)) FILTER (WHERE started_at>=date_trunc('day',stamp,'UTC')),0),
    coalesce(sum(coalesce(estimated_usd,reserved_usd)),0) INTO day_cost,month_cost
    FROM public.aigas_groq_usage WHERE started_at>=date_trunc('month',stamp,'UTC');
  IF day_cost+amount>least(account.daily_usd,daily) OR month_cost+amount>least(account.monthly_usd,monthly)
    THEN RETURN 'BUDGET_CAP_REACHED'; END IF;
  INSERT INTO public.aigas_groq_usage(reservation,started_at,reserved_usd,outcome,metadata)
    VALUES(r,stamp,amount,'RESERVED',details);
  RETURN 'OK';
END $$;

CREATE OR REPLACE FUNCTION public.aigas_groq_finish(r uuid, charge numeric, inputs integer, outputs integer, success boolean, network_failure boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM 1 FROM public.aigas_groq_account WHERE singleton FOR UPDATE;
  IF NOT FOUND OR charge IS NULL THEN RETURN false; END IF;
  UPDATE public.aigas_groq_usage SET finished_at=clock_timestamp(),estimated_usd=charge,
    input_tokens=inputs,output_tokens=outputs,outcome=CASE WHEN success THEN 'SUCCESS' ELSE 'FAILED' END
    WHERE reservation=r AND finished_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  IF network_failure THEN
    UPDATE public.aigas_groq_account SET failures=failures+1,
      open_until=CASE WHEN failures>=4 THEN clock_timestamp()+interval '60 seconds' ELSE open_until END WHERE singleton;
  ELSIF success THEN
    UPDATE public.aigas_groq_account SET failures=0,open_until=NULL WHERE singleton AND (open_until IS NULL OR open_until<=clock_timestamp());
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.aigas_groq_reserve(uuid,numeric,numeric,numeric,integer,jsonb),public.aigas_groq_finish(uuid,numeric,integer,integer,boolean,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aigas_groq_reserve(uuid,numeric,numeric,numeric,integer,jsonb),public.aigas_groq_finish(uuid,numeric,integer,integer,boolean,boolean) TO aigas_runtime;
DO $$
DECLARE client_role name;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('authenticated','anonymous','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.aigas_groq_reserve(uuid,numeric,numeric,numeric,integer,jsonb),public.aigas_groq_finish(uuid,numeric,integer,integer,boolean,boolean) FROM %I',client_role);
    EXECUTE format('REVOKE ALL ON TABLE public.aigas_groq_account,public.aigas_groq_usage FROM %I',client_role);
  END LOOP;
END $$;
COMMIT;
