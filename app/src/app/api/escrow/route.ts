import { NextResponse } from "next/server";
import { getActiveSigner } from "@/lib/auth";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  createEscrowOnChain,
  explorerTxUrl,
  isOnChainConfigured,
  releaseEscrowOnChain,
} from "@/lib/stellar";
import {
  getStore,
  insertEscrow,
  listEscrows,
  markEscrowReleased,
  nextReceiptId,
  saveReceipt,
  updateInvoiceStatus,
} from "@/lib/store";

export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    recipientId: string;
    splitRecipientId?: string;
    splitBps?: number;
    amountUsd: number;
    title: string;
    deadlineHours?: number;
    invoiceId?: string;
  };

  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured." },
      { status: 503 }
    );
  }

  const [store, signer, rates] = await Promise.all([
    Promise.resolve(getStore()),
    getActiveSigner(),
    getLiveRates(),
  ]);

  const recipient =
    store.contacts.find((c) => c.id === body.recipientId) || store.contacts[0];
  const splitContact =
    store.contacts.find((c) => c.id === body.splitRecipientId) || recipient;
  const splitBps = Math.min(9000, Math.max(0, Number(body.splitBps || 0)));
  const amountUsd = Math.max(0.5, Number(body.amountUsd || 10));
  const amountStroops = usdToStroopsLive(amountUsd, rates.xlmUsd);
  const deadline =
    Math.floor(Date.now() / 1000) +
    Math.max(1, Number(body.deadlineHours || 48)) * 3600;
  const title = (body.title || `Escrow for ${recipient.name}`).slice(0, 80);

  const res = await createEscrowOnChain({
    payerAddress: signer.address,
    signerSecret: signer.secret,
    recipientAddress: recipient.address,
    splitRecipientAddress: splitContact.address,
    splitBps,
    amountStroops,
    title,
    deadline,
  });

  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain escrow creation failed" },
      { status: 500 }
    );
  }

  const escrow = await insertEscrow({
    onChainId: res.onChainId,
    title,
    payer: signer.address,
    recipientName: recipient.name,
    recipientAddress: recipient.address,
    splitRecipientName: splitBps > 0 ? splitContact.name : undefined,
    splitBps,
    amountUsd,
    amountStroops,
    status: "open",
    deadline,
    createdAt: Math.floor(Date.now() / 1000),
    txHash: res.txHash,
    explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : undefined,
  });

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "escrow_create" as const,
    title: `Escrow Locked: ${title}`,
    amountUsd,
    amountNgn: Math.round(amountUsd * rates.ngnPerUsd),
    amountStroops,
    settlementMs: Math.max(450, Date.now() - started),
    timestamp: Math.floor(Date.now() / 1000),
    onChain: true,
    txHash: res.txHash,
    explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : undefined,
  };
  await saveReceipt(receipt);

  if (body.invoiceId) {
    await updateInvoiceStatus(body.invoiceId, "escrowed", receipt.id);
  }

  return NextResponse.json({ ok: true, escrow, receipt });
}

export async function PATCH(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as { escrowId: number };
  const [signer, rates] = await Promise.all([getActiveSigner(), getLiveRates()]);

  const escrows = await listEscrows();
  const escrow = escrows.find((e) => e.id === Number(body.escrowId));
  if (!escrow) {
    return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
  }
  if (escrow.payer !== signer.address) {
    return NextResponse.json(
      { error: "Only the wallet that locked this escrow can release it." },
      { status: 403 }
    );
  }
  if (escrow.status !== "open") {
    return NextResponse.json({ error: "Escrow already settled" }, { status: 400 });
  }
  if (!escrow.onChainId) {
    return NextResponse.json({ error: "Missing on-chain escrow ID" }, { status: 400 });
  }

  const res = await releaseEscrowOnChain(escrow.onChainId, signer.secret);
  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || "On-chain escrow release failed" },
      { status: 500 }
    );
  }

  const releaseUrl = res.txHash ? explorerTxUrl(res.txHash) : undefined;
  await markEscrowReleased(escrow.id, res.txHash, releaseUrl);

  const splits =
    escrow.splitBps > 0 && escrow.splitRecipientName
      ? [
          {
            name: escrow.recipientName,
            pct: (10_000 - escrow.splitBps) / 100,
            amountUsd: Number(
              ((escrow.amountUsd * (10_000 - escrow.splitBps)) / 10_000).toFixed(2)
            ),
          },
          {
            name: escrow.splitRecipientName,
            pct: escrow.splitBps / 100,
            amountUsd: Number(
              ((escrow.amountUsd * escrow.splitBps) / 10_000).toFixed(2)
            ),
          },
        ]
      : [{ name: escrow.recipientName, pct: 100, amountUsd: escrow.amountUsd }];

  const receipt = {
    id: await nextReceiptId(),
    onChainId: res.onChainId,
    kind: "escrow_release" as const,
    title: `Escrow Released: ${escrow.title}`,
    amountUsd: escrow.amountUsd,
    amountNgn: Math.round(escrow.amountUsd * rates.ngnPerUsd),
    amountStroops: escrow.amountStroops,
    splits,
    settlementMs: Math.max(410, Date.now() - started),
    timestamp: Math.floor(Date.now() / 1000),
    onChain: true,
    txHash: res.txHash,
    explorerUrl: releaseUrl,
  };
  await saveReceipt(receipt);

  return NextResponse.json({ ok: true, receipt });
}
