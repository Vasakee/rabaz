import { NextResponse } from "next/server";
import { getActiveSigner } from "@/lib/auth";
import { isPaystackConfigured, NIGERIAN_BANKS } from "@/lib/banks";
import { getLiveRates } from "@/lib/rates";
import {
  explorerContractUrl,
  fetchTestnetXlmBalance,
  isOnChainConfigured,
  RABAZ_CONTRACT_ID,
} from "@/lib/stellar";
import {
  getPersistedAgentPolicy,
  getStore,
  listAgentApprovals,
  listAgentLogs,
  listAgentRules,
  listEscrows,
  listInvoices,
  listMilestoneContracts,
  listReceipts,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = getStore();
  const onChain = isOnChainConfigured();
  const signer = await getActiveSigner();
  const [
    liveRates,
    walletBalanceXlm,
    escrows,
    milestoneContracts,
    invoices,
    receipts,
    agentPolicyRaw,
    agentApprovals,
    agentRules,
    agentLogs,
  ] = await Promise.all([
    getLiveRates(),
    fetchTestnetXlmBalance(signer.address),
    listEscrows(),
    listMilestoneContracts(),
    listInvoices(),
    listReceipts(),
    getPersistedAgentPolicy(),
    listAgentApprovals(),
    listAgentRules(),
    listAgentLogs(),
  ]);

  const xlmPrice = Math.max(0.01, liveRates.xlmUsd);
  const agentPolicy = {
    ...agentPolicyRaw,
    maxPerTxStroops: Math.round((agentPolicyRaw.maxPerTxUsd / xlmPrice) * 10_000_000),
    dailyLimitStroops: Math.round((agentPolicyRaw.dailyLimitUsd / xlmPrice) * 10_000_000),
  };

  return NextResponse.json({
    mode: onChain ? "stellar-testnet" : "unconfigured",
    contractId: RABAZ_CONTRACT_ID || null,
    contractExplorerUrl: RABAZ_CONTRACT_ID
      ? explorerContractUrl(RABAZ_CONTRACT_ID)
      : null,
    walletAddress: signer.address,
    walletBalanceXlm,
    paystackLive: isPaystackConfigured(),
    rates: {
      ngnPerUsd: liveRates.ngnPerUsd,
      kesPerUsd: liveRates.kesPerUsd,
      ghsPerUsd: liveRates.ghsPerUsd,
      zarPerUsd: liveRates.zarPerUsd,
      usdPerXlm: liveRates.xlmUsd,
      source: liveRates.source,
      updatedAt: liveRates.updatedAt,
    },
    banks: NIGERIAN_BANKS,
    contacts: store.contacts,
    escrows,
    milestoneContracts,
    invoices,
    agentPolicy,
    agentApprovals,
    agentRules,
    agentLogs,
    receipts,
  });
}
