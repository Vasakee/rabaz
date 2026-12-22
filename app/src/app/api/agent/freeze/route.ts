import { NextResponse } from "next/server";
import { getLiveRates } from "@/lib/rates";
import {
  explorerTxUrl,
  isOnChainConfigured,
  setAgentFrozenOnChain,
} from "@/lib/stellar";
import { getPersistedAgentPolicy, saveAgentPolicy } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json()) as { frozen?: boolean };
  const frozen = Boolean(body.frozen);
  const rates = await getLiveRates();
  const policy = await getPersistedAgentPolicy(rates.xlmUsd);

  if (isOnChainConfigured()) {
    const res = await setAgentFrozenOnChain(policy.agent, frozen);
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 500 });
    }
    await saveAgentPolicy({ ...policy, frozen, txHash: res.txHash });
    return NextResponse.json({
      ok: true,
      frozen,
      onChain: true,
      txHash: res.txHash || null,
      explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : null,
    });
  }

  await saveAgentPolicy({ ...policy, frozen });
  return NextResponse.json({ ok: true, frozen, onChain: false });
}
