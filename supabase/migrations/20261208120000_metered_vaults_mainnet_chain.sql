/* LIVE metered vaults settle on Arc mainnet, chain 5042.

   20260717030000_api_key_mode_isolation paired LIVE with 5042001, the chain id guessed before
   Arc mainnet launched. The real id is 5042, so on a database built from migrations alone every
   mainnet syncVaultMirror upsert breaks this constraint. Production was corrected by hand
   (it already reads exactly this definition), so this file brings every other database in line.
   5042001 stays allowed so no existing row can fail validation. Idempotent: drop then re-add. */
ALTER TABLE public.metered_vaults
    DROP CONSTRAINT IF EXISTS metered_vaults_environment_chain_check;
ALTER TABLE public.metered_vaults
    ADD CONSTRAINT metered_vaults_environment_chain_check
    CHECK (
        (environment = 'TEST' AND settlement_chain_id = 5042002)
        OR (environment = 'LIVE' AND settlement_chain_id IN (5042, 5042001))
    );
