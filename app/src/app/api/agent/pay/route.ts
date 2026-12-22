import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  agentPayOnChain,
  explorerTxUrl,
  isOnChainConfigured,
  signMppAgentVoucher,
} from "@/lib/stellar";
import {
  getPersistedAgentPolicy,
  getStore,
  insertAgentApproval,
  nextReceiptId,
  saveAgentPolicy,
  saveReceipt,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    recipientId?: string;
    recipientAddress?: string;
    recipientName?: string;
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
  const policy = await getPersistedAgentPolicy(rates.xlmUsd);
  const amountUsd = Math.max(0.05, Number(body.amountUsd || 0.5));
  const amountStroops = usdToStroopsLive(amountUsd, rates.xlmUsd);

  const contact = body.simulateUnapproved
    ? {
        id: "rogue",
        name: body.recipientName || "Unverified External Broker",
        handle: "@unknown.ext",
        role: "Unverified External Account",
        address:
          body.recipientAddress ||
          "GD5DJQDDBKGAYNEAXU562HYGOOSYAEOO6AS53PZXBOZGCP5M2OPGMZV3",
      }
    : body.recipientAddress
      ? {
          id: "custom",
          name:
            body.recipientName ||
            `${body.recipientAddress.slice(0, 6)}…${body.recipientAddress.slice(-4)}`,
          handle: "custom",
          role: "External Stellar Wallet",
          address: body.recipientAddress,
        }
      : store.contacts.find((c) => c.id === body.recipientId) || store.contacts[0];

  const purpose = (body.purpose || `Agent payout to ${contact.name}`).slice(0, 80);

  // TIER 3 (HARD REJECT): Agent frozen by kill-switch
  if (policy.frozen) {
    return NextResponse.json(
      {
        decision: "REJECT",
        code: "AGENT_FROZEN",
        error: "Agent is frozen by on-chain SpendGuard kill-switch.",
      },
      { status: 402 }
    );
  }

  // TIER 3 (HARD REJECT): Exceeds hard rolling 24h daily budget
  if (policy.spentTodayUsd + amountUsd > policy.dailyLimitUsd + 0.001) {
    return NextResponse.json(
      {
        decision: "REJECT",
        code: "DAILY_LIMIT_EXCEEDED",
        error: `Exceeds rolling 24h SpendGuard budget ($${policy.spentTodayUsd.toFixed(2)} + $${amountUsd.toFixed(2)} > $${policy.dailyLimitUsd.toFixed(2)}).`,
      },
      { status: 402 }
    );
  }

  // TIER 2 (REQUIRE HUMAN APPROVAL): Unknown vendor OR exceeds autonomous per-tx cap (but still within daily limit)
  const isUnknownVendor =
    policy.allowedRecipients.length > 0 &&
    !policy.allowedRecipients.includes(contact.address);
  const exceedsPerTxCap = amountUsd > policy.maxPerTxUsd + 0.001;

  if (isUnknownVendor || exceedsPerTxCap) {
    const riskReason = isUnknownVendor
      ? `Merchant "${contact.name}" is not on your SpendGuard allowlist.`
      : `Amount ($${amountUsd.toFixed(2)}) exceeds autonomous per-tx cap ($${policy.maxPerTxUsd.toFixed(2)}), but fits within your 24h budget.`;

    const approval = await insertAgentApproval({
      id: `APR-${crypto.randomBytes(3).toString("hex").toUpperCase()}`,
      agentAddress: policy.agent,
      recipientName: contact.name,
      recipientAddress: contact.address,
      amountUsd,
      amountStroops,
      purpose,
      riskReason,
      status: "pending",
      createdAt: Math.floor(Date.now() / 1000),
    });

    return NextResponse.json(
      {
        decision: "REQUIRE_APPROVAL",
        code: isUnknownVendor ? "RECIPIENT_NOT_ALLOWED" : "TX_LIMIT_EXCEEDED",
        error: `${riskReason} Queued for human approval (${approval.id}).`,
        approval,
      },
      { status: 202 }
    );
  }

  // TIER 1 (AUTONOMOUS ALLOW): Sign MPP voucher & execute on-chain via Soroban SpendGuard
  const mppVoucherSig = signMppAgentVoucher(
    policy.agent,
    contact.address,
    amountStroops
  );

  const res = await agentPayOnChain({
    agentAddress: policy.agent,
    recipientAddress: contact.address,
    amountStroops,
    memo: purpose,
  });

  if (!res.ok) {
    return NextResponse.json(
      {
        decision: "REJECT",
        code: "SOROBAN_REJECTED",
        error: res.error || "Rejected on-chain by Soroban SpendGuard.",
      },
      { status: 402 }
    );
  }

  policy.spentTodayStroops += amountStroops;
  policy.spentTodayUsd = Number((policy.spentTodayUsd + amountUsd).toFixed(2));
  await saveAgentPolicy(policy);

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "agent_pay" as const,
    title: purpose,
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
    decision: "ALLOW",
    protocol: "Stellar MPP / Soroban SpendGuard",
    mppVoucherSig,
    policy,
    receipt,
  });
}
