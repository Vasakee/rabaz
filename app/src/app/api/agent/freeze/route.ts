import { NextResponse } from "next/server";
import {
  explorerTxUrl,
  isOnChainConfigured,
  setAgentFrozenOnChain,
} from "@/lib/stellar";
import { getStore } from "@/lib/store";

export async function POST(req: Request) {
  const body = (await req.json()) as { frozen?: boolean };
  const frozen = Boolean(body.frozen);
  const store = getStore();
  store.agentPolicy.frozen = frozen;

  if (isOnChainConfigured()) {
    const res = await setAgentFrozenOnChain(store.agentPolicy.agent, frozen);
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      frozen,
      onChain: true,
      txHash: res.txHash || null,
      explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : null,
    });
  }

  return NextResponse.json({ ok: true, frozen, onChain: false });
}
