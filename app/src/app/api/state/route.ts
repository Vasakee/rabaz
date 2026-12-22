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
  const liveRates = await getLiveRates();
  const [
    walletBalanceXlm,
    escrows,
    milestoneContracts,
    invoices,
    receipts,
    agentPolicy,
    agentApprovals,
  ] = await Promise.all([
    fetchTestnetXlmBalance(signer.address),
    listEscrows(),
    listMilestoneContracts(),
    listInvoices(),
    listReceipts(),
    getPersistedAgentPolicy(liveRates.xlmUsd),
    listAgentApprovals(),
  ]);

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
    receipts,
  });
}
