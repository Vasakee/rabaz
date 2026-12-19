import { getDb } from "./db";
import type {
  AgentPolicyRecord,
  Contact,
  EscrowRecord,
  InvoiceRecord,
  ReceiptRecord,
} from "./types";
import { usdToStroops } from "./voice-parser";

export interface RabazStore {
  adminAddress: string;
  contacts: Contact[];
  agentPolicy: AgentPolicyRecord;
}

const g = globalThis as unknown as { __rabazMeta?: RabazStore };

export function getStore(): RabazStore {
  if (!g.__rabazMeta) {
    const adminAddress =
      process.env.RABAZ_ADMIN_ADDR ||
      "GCAQM2TJT2R5B7ACV25NJMWGBARAYEH6QIMKMRSJUHOO34VVJ6BZXAGG";
    const agentAddress =
      process.env.RABAZ_AGENT_ADDR ||
      "GDUFYTPQRJ3XTJJHSMSYNINT4J2JPL3XJKVY6FKTK6FIJTRMNRWBWRAQ";
    const tundeAddress =
      process.env.RABAZ_TUNDE_ADDR ||
      "GBWMO42KRTZEKFKKK3A5RA6BBALIRTTNYJHUULQJHTQ63AQ7SYEH5EZE";
    const mayaAddress =
      process.env.RABAZ_MAYA_ADDR ||
      "GAVSUARYUJ4RZPWYTE6EJJ4FB2SO5FQDLPYHJDLUMRWBNW3ST55NWFCO";
    const savingsAddress =
      process.env.RABAZ_SAVINGS_ADDR ||
      "GBLHXU3MWMDMLBBJCYA6PNQFHPEBWMWRFURBZLS7ZZQZTPGKOU237QT4";

    g.__rabazMeta = {
      adminAddress,
      contacts: [
        {
          id: "tunde",
          name: "Tunde",
          handle: "@tunde.lagos",
          role: "Frontend Engineer · Lagos",
          address: tundeAddress,
        },
        {
          id: "maya",
          name: "Maya",
          handle: "@maya.studio",
          role: "Product Designer · London",
          address: mayaAddress,
        },
        {
          id: "savings",
          name: "Savings Vault",
          handle: "@vault.rabaz",
          role: "Auto-Split Tax & Savings Vault",
          address: savingsAddress,
        },
      ],
      agentPolicy: {
        owner: adminAddress,
        agent: agentAddress,
        maxPerTxUsd: 1.25,
        dailyLimitUsd: 5.0,
        spentTodayUsd: 0,
        maxPerTxStroops: 50_000_000,
        dailyLimitStroops: 200_000_000,
        spentTodayStroops: 0,
        allowedRecipients: [tundeAddress, mayaAddress, savingsAddress],
        frozen: false,
      },
    };
  }
  return g.__rabazMeta;
}

export function listEscrows(): EscrowRecord[] {
  const rows = getDb()
    .prepare("SELECT * FROM escrows ORDER BY id DESC LIMIT 50")
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    onChainId: r.on_chain_id ? Number(r.on_chain_id) : undefined,
    title: String(r.title),
    payer: String(r.payer),
    recipientName: String(r.recipient_name),
    recipientAddress: String(r.recipient_address),
    splitRecipientName: r.split_recipient_name ? String(r.split_recipient_name) : undefined,
    splitBps: Number(r.split_bps),
    amountUsd: Number(r.amount_usd),
    amountStroops: Number(r.amount_stroops),
    status: String(r.status) as "open" | "released" | "refunded",
    deadline: Number(r.deadline),
    createdAt: Number(r.created_at),
    txHash: r.tx_hash ? String(r.tx_hash) : undefined,
    explorerUrl: r.explorer_url ? String(r.explorer_url) : undefined,
    releaseTxHash: r.release_tx_hash ? String(r.release_tx_hash) : undefined,
    releaseExplorerUrl: r.release_explorer_url ? String(r.release_explorer_url) : undefined,
  }));
}

export function insertEscrow(e: Omit<EscrowRecord, "id">): EscrowRecord {
  const res = getDb()
    .prepare(
      `INSERT INTO escrows (on_chain_id, title, payer, recipient_name, recipient_address, split_recipient_name, split_bps, amount_usd, amount_stroops, status, deadline, created_at, tx_hash, explorer_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      e.onChainId ?? null,
      e.title,
      e.payer,
      e.recipientName,
      e.recipientAddress,
      e.splitRecipientName ?? null,
      e.splitBps,
      e.amountUsd,
      e.amountStroops,
      e.status,
      e.deadline,
      e.createdAt,
      e.txHash ?? null,
      e.explorerUrl ?? null
    );
  return { ...e, id: Number(res.lastInsertRowid) };
}

export function markEscrowReleased(
  id: number,
  releaseTxHash?: string,
  releaseExplorerUrl?: string
): void {
  getDb()
    .prepare(
      `UPDATE escrows SET status = 'released', release_tx_hash = ?, release_explorer_url = ? WHERE id = ?`
    )
    .run(releaseTxHash ?? null, releaseExplorerUrl ?? null, id);
}

export function listInvoices(): InvoiceRecord[] {
  const db = getDb();
  const countRow = db.prepare("SELECT COUNT(*) as c FROM invoices").get() as { c: number };
  if (countRow.c === 0) {
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `INSERT INTO invoices (id, title, merchant_name, recipient_id, split_recipient_id, split_bps, amount_usd, amount_stroops, escrow_protected, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "RBZ-1042",
      "Brand Identity & Landing Page Sprint",
      "Maya Studio",
      "maya",
      "savings",
      1500,
      12,
      usdToStroops(12),
      1,
      "unpaid",
      now - 3600
    );
    db.prepare(
      `INSERT INTO invoices (id, title, merchant_name, recipient_id, split_recipient_id, split_bps, amount_usd, amount_stroops, escrow_protected, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "RBZ-1043",
      "API Integration & Deployment",
      "Tunde Dev",
      "tunde",
      "maya",
      2000,
      8,
      usdToStroops(8),
      0,
      "unpaid",
      now - 1800
    );
  }

  const rows = db
    .prepare("SELECT * FROM invoices ORDER BY created_at DESC LIMIT 50")
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    merchantName: String(r.merchant_name),
    recipientId: String(r.recipient_id),
    splitRecipientId: r.split_recipient_id ? String(r.split_recipient_id) : undefined,
    splitBps: Number(r.split_bps),
    amountUsd: Number(r.amount_usd),
    amountStroops: Number(r.amount_stroops),
    escrowProtected: Boolean(r.escrow_protected),
    status: String(r.status) as "unpaid" | "paid" | "escrowed",
    createdAt: Number(r.created_at),
    receiptId: r.receipt_id ? String(r.receipt_id) : undefined,
  }));
}

export function insertInvoice(inv: InvoiceRecord): void {
  getDb()
    .prepare(
      `INSERT INTO invoices (id, title, merchant_name, recipient_id, split_recipient_id, split_bps, amount_usd, amount_stroops, escrow_protected, status, created_at, receipt_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      inv.id,
      inv.title,
      inv.merchantName,
      inv.recipientId,
      inv.splitRecipientId ?? null,
      inv.splitBps,
      inv.amountUsd,
      inv.amountStroops,
      inv.escrowProtected ? 1 : 0,
      inv.status,
      inv.createdAt,
      inv.receiptId ?? null
    );
}

export function updateInvoiceStatus(
  id: string,
  status: "paid" | "escrowed",
  receiptId: string
): void {
  getDb()
    .prepare("UPDATE invoices SET status = ?, receipt_id = ? WHERE id = ?")
    .run(status, receiptId, id);
}

export function nextReceiptId(): string {
  const row = getDb()
    .prepare("SELECT COUNT(*) as c FROM receipts")
    .get() as { c: number };
  return `RCP-${101 + Number(row.c)}`;
}

export function saveReceipt(r: ReceiptRecord): void {
  getDb()
    .prepare(
      `INSERT INTO receipts (id, on_chain_id, kind, title, amount_usd, amount_ngn, amount_stroops, splits_json, settlement_ms, timestamp, on_chain, tx_hash, explorer_url, mpp_voucher_sig)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      r.id,
      r.onChainId ?? null,
      r.kind,
      r.title,
      r.amountUsd,
      r.amountNgn,
      r.amountStroops,
      r.splits ? JSON.stringify(r.splits) : null,
      r.settlementMs,
      r.timestamp,
      r.onChain ? 1 : 0,
      r.txHash ?? null,
      r.explorerUrl ?? null,
      r.mppVoucherSig ?? null
    );
}

export function listReceipts(): ReceiptRecord[] {
  const rows = getDb()
    .prepare("SELECT * FROM receipts ORDER BY timestamp DESC LIMIT 50")
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    onChainId: r.on_chain_id ? Number(r.on_chain_id) : undefined,
    kind: String(r.kind) as ReceiptRecord["kind"],
    title: String(r.title),
    amountUsd: Number(r.amount_usd),
    amountNgn: Number(r.amount_ngn),
    amountStroops: Number(r.amount_stroops),
    splits: r.splits_json ? JSON.parse(String(r.splits_json)) : undefined,
    settlementMs: Number(r.settlement_ms),
    timestamp: Number(r.timestamp),
    onChain: Boolean(r.on_chain),
    txHash: r.tx_hash ? String(r.tx_hash) : undefined,
    explorerUrl: r.explorer_url ? String(r.explorer_url) : undefined,
    mppVoucherSig: r.mpp_voucher_sig ? String(r.mpp_voucher_sig) : undefined,
  }));
}
