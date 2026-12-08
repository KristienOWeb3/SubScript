/* Clears the Supabase security advisor's function warnings (2026-12-08).

   1. Four trigger functions ran with the caller's search_path. Pin it to public (plus pg_temp
      last, so a temp object can never shadow a real one). Their bodies already resolve every
      name in public, so behaviour is unchanged.
   2. rls_auto_enable() is Supabase's event-trigger helper that turns RLS on for new public
      tables. It is SECURITY DEFINER and was executable by anon and authenticated through
      /rest/v1/rpc. Called that way it can only error, but nothing outside the database needs
      it, so revoke the grant. The owner (postgres) keeps EXECUTE, so the event trigger still
      fires. It only exists where the dashboard created it, hence the guard. */
ALTER FUNCTION public.enforce_user_commit_vault_lineage() SET search_path = public, pg_temp;
ALTER FUNCTION public.enforce_merchant_id_immutable() SET search_path = public, pg_temp;
ALTER FUNCTION public.assign_merchant_commit_slug() SET search_path = public, pg_temp;
ALTER FUNCTION public.enforce_merchant_commit_slug_immutable() SET search_path = public, pg_temp;

DO $$
BEGIN
    IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
        REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
    END IF;
END
$$;
