import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  explorerTxUrl,
  isOnChainConfigured,
  setAgentPolicyOnChain,
} from "@/lib/stellar";
import { getPersistedAgentPolicy, saveAgentPolicy } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured." },
      { status: 503 }
    );
  }

  const body = (await req.json()) as {
    maxPerTxUsd: number;
    dailyLimitUsd: number;
    allowedRecipients?: string[];
  };

  const maxPerTxUsd = Number(body.maxPerTxUsd);
  const dailyLimitUsd = Number(body.dailyLimitUsd);

  if (
    !Number.isFinite(maxPerTxUsd) ||
    !Number.isFinite(dailyLimitUsd) ||
    maxPerTxUsd <= 0 ||
    dailyLimitUsd <= 0 ||
    maxPerTxUsd > dailyLimitUsd
  ) {
    return NextResponse.json(
      { error: "Per-tx cap must be > $0 and less than or equal to the 24h daily limit." },
      { status: 400 }
    );
  }

  const allowedRecipients = Array.isArray(body.allowedRecipients)
    ? body.allowedRecipients
        .map((a) => a.trim())
        .filter((a) => a.length > 0)
    : [];

  for (const addr of allowedRecipients) {
    if (!StrKey.isValidEd25519PublicKey(addr)) {
      return NextResponse.json(
        { error: `Invalid Stellar G... address in allowlist: ${addr}` },
        { status: 400 }
      );
    }
  }

  const rates = await getLiveRates();
  const current = await getPersistedAgentPolicy(rates.xlmUsd);

  const maxPerTxStroops = usdToStroopsLive(maxPerTxUsd, rates.xlmUsd);
  const dailyLimitStroops = usdToStroopsLive(dailyLimitUsd, rates.xlmUsd);

  // Sync directly to Soroban SpendGuard on Stellar Testnet
  const res = await setAgentPolicyOnChain({
    ownerAddress: current.owner,
    agentAddress: current.agent,
    maxPerTxStroops,
    dailyLimitStroops,
    allowedRecipients,
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain set_agent_policy failed." },
      { status: 500 }
    );
  }

  const updated = {
    ...current,
    maxPerTxUsd: Number(maxPerTxUsd.toFixed(2)),
    dailyLimitUsd: Number(dailyLimitUsd.toFixed(2)),
    maxPerTxStroops,
    dailyLimitStroops,
    allowedRecipients,
    txHash: res.txHash,
  };
  await saveAgentPolicy(updated);

  return NextResponse.json({
    ok: true,
    policy: updated,
    txHash: res.txHash,
    explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : undefined,
  });
}
