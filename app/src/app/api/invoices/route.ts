import { NextResponse } from "next/server";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import { insertInvoice, listInvoices } from "@/lib/store";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    title?: string;
    merchantName?: string;
    recipientId?: string;
    splitRecipientId?: string;
    splitBps?: number;
    amountUsd?: number;
    escrowProtected?: boolean;
  };

  const [rates, existing] = await Promise.all([getLiveRates(), listInvoices()]);
  const amountUsd = Math.max(1, Number(body.amountUsd || 15));
  const id = `RBZ-${1044 + existing.length}`;
  const invoice = {
    id,
    title: (body.title || "Design & Engineering Milestone").slice(0, 80),
    merchantName: (body.merchantName || "rabaz Studio").slice(0, 40),
    recipientId: body.recipientId || "maya",
    splitRecipientId: body.splitRecipientId || "savings",
    splitBps: Math.min(9000, Math.max(0, Number(body.splitBps ?? 1500))),
    amountUsd,
    amountStroops: usdToStroopsLive(amountUsd, rates.xlmUsd),
    escrowProtected: Boolean(body.escrowProtected),
    status: "unpaid" as const,
    createdAt: Math.floor(Date.now() / 1000),
  };

  await insertInvoice(invoice);
  return NextResponse.json({ ok: true, invoice });
}
