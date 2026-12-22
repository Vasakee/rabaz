import { NextResponse } from "next/server";
import { getActiveSigner } from "@/lib/auth";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  executeSplitOnChain,
  explorerTxUrl,
  isOnChainConfigured,
} from "@/lib/stellar";
import {
  getStore,
  nextReceiptId,
  saveReceipt,
  updateInvoiceStatus,
} from "@/lib/store";

export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    amountUsd: number;
    splits: Array<{ recipientId: string; bps: number }>;
    memo?: string;
    invoiceId?: string;
  };

  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured on this server." },
      { status: 503 }
    );
  }

  const [store, signer, rates] = await Promise.all([
    Promise.resolve(getStore()),
    getActiveSigner(),
    getLiveRates(),
  ]);

  const amountUsd = Math.max(0.25, Number(body.amountUsd || 0));
  const amountStroops = usdToStroopsLive(amountUsd, rates.xlmUsd);

  const resolvedSplits = (body.splits || []).map((s) => {
    const contact =
      store.contacts.find((c) => c.id === s.recipientId) || store.contacts[0];
    return { contact, bps: Number(s.bps) };
  });

  const totalBps = resolvedSplits.reduce((acc, s) => acc + s.bps, 0);
  if (!resolvedSplits.length || totalBps !== 10_000) {
    return NextResponse.json(
      { error: "Split percentages must add up to 100%." },
      { status: 400 }
    );
  }

  const res = await executeSplitOnChain({
    payerAddress: signer.address,
    signerSecret: signer.secret,
    totalAmountStroops: amountStroops,
    splits: resolvedSplits.map((s) => ({
      recipient: s.contact.address,
      bps: s.bps,
    })),
    memo: (body.memo || "rabaz atomic split").slice(0, 80),
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain split payment failed" },
      { status: 500 }
    );
  }

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "split" as const,
    title: body.memo || "Atomic Multi-Split Payment",
    amountUsd,
    amountNgn: Math.round(amountUsd * rates.ngnPerUsd),
    amountStroops,
    splits: resolvedSplits.map((s) => ({
      name: s.contact.name,
      pct: s.bps / 100,
      amountUsd: Number(((amountUsd * s.bps) / 10_000).toFixed(2)),
    })),
    settlementMs: Math.max(420, Date.now() - started),
    timestamp: Math.floor(Date.now() / 1000),
    onChain: true,
    txHash: res.txHash,
    explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : undefined,
  };

  await saveReceipt(receipt);
  if (body.invoiceId) {
    await updateInvoiceStatus(body.invoiceId, "paid", receipt.id);
  }

  return NextResponse.json({ ok: true, receipt });
}
