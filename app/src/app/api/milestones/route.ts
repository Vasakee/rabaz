import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import { getActiveSigner } from "@/lib/auth";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  approveMilestoneOnChain,
  createMilestoneContractOnChain,
  explorerTxUrl,
  isOnChainConfigured,
  rejectMilestoneOnChain,
} from "@/lib/stellar";
import {
  getStore,
  insertMilestoneContract,
  listMilestoneContracts,
  nextReceiptId,
  saveReceipt,
  updateMilestoneContractMilestones,
} from "@/lib/store";
import type { MilestoneItemRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const contracts = await listMilestoneContracts();
  return NextResponse.json({ contracts });
}

export async function POST(req: Request) {
  const started = Date.now();
  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured." },
      { status: 503 }
    );
  }

  const body = (await req.json()) as {
    title: string;
    contractorId?: string;
    contractorAddress?: string;
    contractorName?: string;
    currency?: "USD" | "NGN";
    totalAmount: number;
    milestones: Array<{ title: string; pct: number }>;
  };

  const [store, signer, rates] = await Promise.all([
    Promise.resolve(getStore()),
    getActiveSigner(),
    getLiveRates(),
  ]);

  // Resolve contractor address + name
  let contractorAddress = (body.contractorAddress || "").trim();
  let contractorName = (body.contractorName || "").trim();
  if (!contractorAddress && body.contractorId) {
    const contact = store.contacts.find((c) => c.id === body.contractorId);
    if (contact) {
      contractorAddress = contact.address;
      contractorName = contractorName || contact.name;
    }
  }
  if (!contractorAddress || !StrKey.isValidEd25519PublicKey(contractorAddress)) {
    return NextResponse.json(
      { error: "Please select a contractor or enter a valid Stellar G... wallet address." },
      { status: 400 }
    );
  }
  if (!contractorName) {
    contractorName = `${contractorAddress.slice(0, 6)}…${contractorAddress.slice(-4)}`;
  }

  const currency = body.currency === "NGN" ? "NGN" : "USD";
  const rawAmt = Number(body.totalAmount || 0);
  if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
    return NextResponse.json(
      { error: "Enter a positive contract total amount." },
      { status: 400 }
    );
  }

  const totalUsd =
    currency === "NGN"
      ? Number((rawAmt / rates.ngnPerUsd).toFixed(2))
      : Number(rawAmt.toFixed(2));
  const totalNgn =
    currency === "NGN"
      ? Math.round(rawAmt)
      : Math.round(totalUsd * rates.ngnPerUsd);

  if (totalUsd < 0.5) {
    return NextResponse.json(
      { error: "Minimum milestone contract value is $0.50 USD." },
      { status: 400 }
    );
  }

  const rawMilestones = Array.isArray(body.milestones) ? body.milestones : [];
  if (rawMilestones.length === 0 || rawMilestones.length > 10) {
    return NextResponse.json(
      { error: "Add between 1 and 10 milestones." },
      { status: 400 }
    );
  }

  const normalized = rawMilestones.map((m, idx) => ({
    title: (m.title || `Milestone ${idx + 1}`).trim().slice(0, 60),
    pct: Number(m.pct || 0),
    bps: Math.round(Number(m.pct || 0) * 100),
  }));

  const totalBps = normalized.reduce((acc, m) => acc + m.bps, 0);
  if (normalized.some((m) => m.bps <= 0) || totalBps !== 10_000) {
    return NextResponse.json(
      {
        error: `Milestone percentages must each be > 0% and sum to exactly 100% (currently ${(totalBps / 100).toFixed(1)}%).`,
      },
      { status: 400 }
    );
  }

  const totalStroops = usdToStroopsLive(totalUsd, rates.xlmUsd);
  const title = (body.title || `Contract with ${contractorName}`).trim().slice(0, 80);

  const res = await createMilestoneContractOnChain({
    payerAddress: signer.address,
    signerSecret: signer.secret,
    contractorAddress,
    totalAmountStroops: totalStroops,
    title,
    milestones: normalized.map((m) => ({ title: m.title, bps: m.bps })),
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain milestone contract creation failed." },
      { status: 500 }
    );
  }

  let allocatedStroops = 0;
  const milestoneItems: MilestoneItemRecord[] = normalized.map((m, idx) => {
    const stroops =
      idx === normalized.length - 1
        ? totalStroops - allocatedStroops
        : Math.floor((totalStroops * m.bps) / 10_000);
    allocatedStroops += stroops;
    return {
      index: idx,
      title: m.title,
      bps: m.bps,
      pct: m.bps / 100,
      amountUsd: Number(((totalUsd * m.bps) / 10_000).toFixed(2)),
      amountNgn: Math.round((totalNgn * m.bps) / 10_000),
      amountStroops: stroops,
      status: "pending",
    };
  });

  const explorerUrl = res.txHash ? explorerTxUrl(res.txHash) : undefined;
  const now = Math.floor(Date.now() / 1000);

  const contract = await insertMilestoneContract({
    onChainId: res.onChainId,
    userId: signer.userId,
    title,
    payer: signer.address,
    contractorName,
    contractorAddress,
    totalUsd,
    totalNgn,
    totalStroops,
    milestones: milestoneItems,
    createdAt: now,
    txHash: res.txHash,
    explorerUrl,
  });

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "milestone_create" as const,
    title: `Milestone Contract Locked (${milestoneItems.length} stages): ${title}`,
    amountUsd: totalUsd,
    amountNgn: totalNgn,
    amountStroops: totalStroops,
    splits: milestoneItems.map((m) => ({
      name: `${m.title} (${m.pct}%)`,
      pct: m.pct,
      amountUsd: m.amountUsd,
    })),
    settlementMs: Math.max(450, Date.now() - started),
    timestamp: now,
    onChain: true,
    txHash: res.txHash,
    explorerUrl,
  };
  await saveReceipt(receipt);

  return NextResponse.json({ ok: true, contract, receipt });
}

export async function PATCH(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    contractId: number;
    milestoneIndex: number;
    action: "approve" | "reject";
  };

  if (body.action !== "approve" && body.action !== "reject") {
    return NextResponse.json(
      { error: "Action must be 'approve' or 'reject'." },
      { status: 400 }
    );
  }

  const [signer, rates, contracts] = await Promise.all([
    getActiveSigner(),
    getLiveRates(),
    listMilestoneContracts(),
  ]);

  const mc = contracts.find((c) => c.id === Number(body.contractId));
  if (!mc) {
    return NextResponse.json({ error: "Milestone contract not found." }, { status: 404 });
  }
  if (mc.payer !== signer.address) {
    return NextResponse.json(
      {
        error:
          "Only the wallet that created this milestone contract can approve or refund milestones.",
      },
      { status: 403 }
    );
  }
  if (!mc.onChainId) {
    return NextResponse.json(
      { error: "Missing on-chain milestone contract ID." },
      { status: 400 }
    );
  }

  const idx = Number(body.milestoneIndex);
  const item = mc.milestones[idx];
  if (!item) {
    return NextResponse.json({ error: "Milestone not found." }, { status: 404 });
  }
  if (item.status !== "pending") {
    return NextResponse.json(
      { error: `Milestone "${item.title}" is already ${item.status}.` },
      { status: 400 }
    );
  }

  const res =
    body.action === "approve"
      ? await approveMilestoneOnChain({
          contractId: mc.onChainId,
          milestoneIndex: idx,
          signerSecret: signer.secret,
        })
      : await rejectMilestoneOnChain({
          contractId: mc.onChainId,
          milestoneIndex: idx,
          signerSecret: signer.secret,
        });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain milestone settlement failed." },
      { status: 500 }
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const txUrl = res.txHash ? explorerTxUrl(res.txHash) : undefined;
  const updatedMilestones: MilestoneItemRecord[] = mc.milestones.map((m, i) =>
    i === idx
      ? {
          ...m,
          status: body.action === "approve" ? "paid" : "rejected",
          txHash: res.txHash,
          explorerUrl: txUrl,
          settledAt: now,
        }
      : m
  );

  await updateMilestoneContractMilestones(mc.id, updatedMilestones);

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind:
      body.action === "approve"
        ? ("milestone_paid" as const)
        : ("milestone_rejected" as const),
    title:
      body.action === "approve"
        ? `Milestone Paid (${item.pct}%): ${mc.title} · ${item.title}`
        : `Milestone Not Met (${item.pct}% Refunded): ${mc.title} · ${item.title}`,
    amountUsd: item.amountUsd,
    amountNgn: Math.round(item.amountUsd * rates.ngnPerUsd),
    amountStroops: item.amountStroops,
    splits: [
      {
        name:
          body.action === "approve"
            ? `${mc.contractorName} (Milestone Met)`
            : "Refunded to Client (Not Met)",
        pct: item.pct,
        amountUsd: item.amountUsd,
      },
    ],
    settlementMs: Math.max(410, Date.now() - started),
    timestamp: now,
    onChain: true,
    txHash: res.txHash,
    explorerUrl: txUrl,
  };
  await saveReceipt(receipt);

  return NextResponse.json({
    ok: true,
    contract: { ...mc, milestones: updatedMilestones },
    receipt,
  });
}
