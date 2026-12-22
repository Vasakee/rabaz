import { NextResponse } from "next/server";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  agentPayOnChain,
  explorerTxUrl,
  isOnChainConfigured,
  signMppAgentVoucher,
} from "@/lib/stellar";
import { getStore, nextReceiptId, saveReceipt } from "@/lib/store";

export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    recipientId?: string;
    amountUsd?: number;
    purpose?: string;
    simulateUnapproved?: boolean;
  };

  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured." },
      { status: 503 }
    );
  }

  const [store, rates] = await Promise.all([
    Promise.resolve(getStore()),
    getLiveRates(),
  ]);
  const policy = store.agentPolicy;
  const amountUsd = Math.max(0.05, Number(body.amountUsd || 0.5));
  const amountStroops = usdToStroopsLive(amountUsd, rates.xlmUsd);

  const contact = body.simulateUnapproved
    ? {
        id: "rogue",
        name: "Unapproved Vendor",
        handle: "@unknown.ext",
        role: "Unverified External Account",
        address: "GD5DJQDDBKGAYNEAXU562HYGOOSYAEOO6AS53PZXBOZGCP5M2OPGMZV3",
      }
    : store.contacts.find((c) => c.id === body.recipientId) || store.contacts[0];

  if (policy.frozen) {
    return NextResponse.json(
      {
        code: "AGENT_FROZEN",
        error: "Agent is frozen by on-chain SpendGuard kill-switch.",
      },
      { status: 402 }
    );
  }
  if (
    policy.allowedRecipients.length > 0 &&
    !policy.allowedRecipients.includes(contact.address)
  ) {
    return NextResponse.json(
      {
        code: "RECIPIENT_NOT_ALLOWED",
        error: `Recipient "${contact.name}" is not on your SpendGuard allowlist.`,
      },
      { status: 402 }
    );
  }
  if (amountStroops > policy.maxPerTxStroops) {
    return NextResponse.json(
      {
        code: "TX_LIMIT_EXCEEDED",
        error: `Amount ($${amountUsd.toFixed(2)}) exceeds per-transaction cap ($${policy.maxPerTxUsd.toFixed(2)}).`,
      },
      { status: 402 }
    );
  }
  if (policy.spentTodayStroops + amountStroops > policy.dailyLimitStroops) {
    return NextResponse.json(
      {
        code: "DAILY_LIMIT_EXCEEDED",
        error: `Exceeds rolling 24h SpendGuard cap ($${policy.dailyLimitUsd.toFixed(2)}).`,
      },
      { status: 402 }
    );
  }

  const mppVoucherSig = signMppAgentVoucher(
    policy.agent,
    contact.address,
    amountStroops
  );

  const res = await agentPayOnChain({
    agentAddress: policy.agent,
    recipientAddress: contact.address,
    amountStroops,
    memo: (body.purpose || `Agent payout to ${contact.name}`).slice(0, 80),
  });

  if (!res.ok) {
    return NextResponse.json(
      { code: "SOROBAN_REJECTED", error: res.error || "Rejected on-chain" },
      { status: 402 }
    );
  }

  policy.spentTodayStroops += amountStroops;
  policy.spentTodayUsd = Number((policy.spentTodayUsd + amountUsd).toFixed(2));

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "agent_pay" as const,
    title: body.purpose || `AI Agent paid ${contact.name}`,
    amountUsd,
    amountNgn: Math.round(amountUsd * rates.ngnPerUsd),
    amountStroops,
    splits: [{ name: contact.name, pct: 100, amountUsd }],
    settlementMs: Math.max(390, Date.now() - started),
    timestamp: Math.floor(Date.now() / 1000),
    onChain: true,
    txHash: res.txHash,
    explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : undefined,
    mppVoucherSig,
  };
  await saveReceipt(receipt);

  return NextResponse.json({
    ok: true,
    protocol: "MPP/x402 · Stellar Protocol 30",
    voucherSignature: mppVoucherSig,
    receipt,
    policy,
  });
}
