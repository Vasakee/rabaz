import { NextResponse } from "next/server";
import { getActiveSigner } from "@/lib/auth";
import { getLiveRates } from "@/lib/rates";
import {
  executeSplitOnChain,
  explorerTxUrl,
  isOnChainConfigured,
  signMppAgentVoucher,
} from "@/lib/stellar";
import {
  getPersistedAgentPolicy,
  listAgentApprovals,
  nextReceiptId,
  saveAgentPolicy,
  saveReceipt,
  updateAgentApprovalStatus,
} from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const approvals = await listAgentApprovals();
  return NextResponse.json({ approvals });
}

export async function PATCH(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    id: string;
    action: "approve" | "reject";
  };

  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json(
      { error: "Action must be 'approve' or 'reject'." },
      { status: 400 }
    );
  }

  const approvals = await listAgentApprovals();
  const item = approvals.find((a) => a.id === body.id);
  if (!item) {
    return NextResponse.json({ error: "Approval request not found." }, { status: 404 });
  }
  if (item.status !== "pending") {
    return NextResponse.json(
      { error: `Request ${item.id} is already ${item.status}.` },
      { status: 400 }
    );
  }

  if (body.action === "reject") {
    await updateAgentApprovalStatus(item.id, "rejected");
    return NextResponse.json({
      ok: true,
      approval: { ...item, status: "rejected" },
    });
  }

  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured." },
      { status: 503 }
    );
  }

  const [signer, rates] = await Promise.all([getActiveSigner(), getLiveRates()]);
  const policy = await getPersistedAgentPolicy(rates.xlmUsd);

  // Human owner explicitly overrides the risk flag and settles on-chain
  const res = await executeSplitOnChain({
    payerAddress: signer.address,
    signerSecret: signer.secret,
    totalAmountStroops: item.amountStroops,
    splits: [{ recipient: item.recipientAddress, bps: 10_000 }],
    memo: `Owner-Approved Agent: ${item.purpose}`.slice(0, 80),
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain settlement failed." },
      { status: 500 }
    );
  }

  const explorerUrl = res.txHash ? explorerTxUrl(res.txHash) : undefined;
  await updateAgentApprovalStatus(item.id, "approved", res.txHash, explorerUrl);

  policy.spentTodayStroops += item.amountStroops;
  policy.spentTodayUsd = Number((policy.spentTodayUsd + item.amountUsd).toFixed(2));
  await saveAgentPolicy(policy);

  const mppVoucherSig = signMppAgentVoucher(
    item.agentAddress,
    item.recipientAddress,
    item.amountStroops
  );

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "agent_pay" as const,
    title: `Approved Agent Pay: ${item.purpose}`,
    amountUsd: item.amountUsd,
    amountNgn: Math.round(item.amountUsd * rates.ngnPerUsd),
    amountStroops: item.amountStroops,
    splits: [{ name: item.recipientName, pct: 100, amountUsd: item.amountUsd }],
    settlementMs: Math.max(410, Date.now() - started),
    timestamp: Math.floor(Date.now() / 1000),
    onChain: true,
    txHash: res.txHash,
    explorerUrl,
    mppVoucherSig,
  };
  await saveReceipt(receipt);

  return NextResponse.json({
    ok: true,
    approval: {
      ...item,
      status: "approved",
      txHash: res.txHash,
      explorerUrl,
    },
    receipt,
  });
}
