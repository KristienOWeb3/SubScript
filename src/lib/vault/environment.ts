import { ARC_MAINNET_CHAIN_ID, ARC_TESTNET_CHAIN_ID, SUBSCRIPT_VAULT_CHAIN_ID } from "@/lib/contracts/constants";

export type VaultEnvironment = "TEST" | "LIVE";

export type VaultScope = {
    environment: VaultEnvironment;
    settlementChainId: number;
};

/**
 * The only metered_vaults rows an API key may read or bill. The key's mode picks the
 * environment, and each environment settles on exactly one chain: sk_test_ reaches TEST vaults
 * on Arc testnet, sk_live_ reaches LIVE vaults on Arc mainnet. syncVaultMirror writes rows
 * with the same pairing, and metered_vaults_environment_chain_check enforces it in the DB.
 */
export function vaultScopeForKeyMode(mode: "test" | "live"): VaultScope {
    return mode === "live"
        ? { environment: "LIVE", settlementChainId: ARC_MAINNET_CHAIN_ID }
        : { environment: "TEST", settlementChainId: ARC_TESTNET_CHAIN_ID };
}

/**
 * The vault rows this deployment's own vault contract mirrors, for dashboard session routes
 * (which have no key mode). Same pairing syncVaultMirror writes.
 */
export function deploymentVaultScope(): VaultScope {
    return {
        environment: SUBSCRIPT_VAULT_CHAIN_ID === ARC_MAINNET_CHAIN_ID ? "LIVE" : "TEST",
        settlementChainId: SUBSCRIPT_VAULT_CHAIN_ID,
    };
}
