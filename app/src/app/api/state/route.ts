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
  getStore,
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
    walletBalanceXlm,
    liveRates,
    escrows,
    milestoneContracts,
    invoices,
    receipts,
  ] = await Promise.all([
    fetchTestnetXlmBalance(signer.address),
    getLiveRates(),
    listEscrows(),
    listMilestoneContracts(),
    listInvoices(),
    listReceipts(),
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
    agentPolicy: store.agentPolicy,
    receipts,
  });
}
