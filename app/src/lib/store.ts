import { dbAll, dbOne, dbRun } from "./db";
import type {
  AgentApprovalRecord,
  AgentPolicyRecord,
  Contact,
  EscrowRecord,
  InvoiceRecord,
  MilestoneContractRecord,
  MilestoneItemRecord,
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

export async function listEscrows(): Promise<EscrowRecord[]> {
  const rows = await dbAll(
    "SELECT * FROM rabaz_escrows ORDER BY id DESC LIMIT 50"
  );
  return rows.map((r) => ({
    id: Number(r.id),
    onChainId: r.on_chain_id ? Number(r.on_chain_id) : undefined,
    title: String(r.title),
    payer: String(r.payer),
    recipientName: String(r.recipient_name),
    recipientAddress: String(r.recipient_address),
    splitRecipientName: r.split_recipient_name
      ? String(r.split_recipient_name)
      : undefined,
    splitBps: Number(r.split_bps),
    amountUsd: Number(r.amount_usd),
    amountStroops: Number(r.amount_stroops),
    status: String(r.status) as "open" | "released" | "refunded",
    deadline: Number(r.deadline),
    createdAt: Number(r.created_at),
    txHash: r.tx_hash ? String(r.tx_hash) : undefined,
    explorerUrl: r.explorer_url ? String(r.explorer_url) : undefined,
    releaseTxHash: r.release_tx_hash ? String(r.release_tx_hash) : undefined,
    releaseExplorerUrl: r.release_explorer_url
      ? String(r.release_explorer_url)
      : undefined,
  }));
}

export async function insertEscrow(
  e: Omit<EscrowRecord, "id">
): Promise<EscrowRecord> {
  const row = await dbOne(
    `INSERT INTO rabaz_escrows (on_chain_id, title, payer, recipient_name, recipient_address, split_recipient_name, split_bps, amount_usd, amount_stroops, status, deadline, created_at, tx_hash, explorer_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING id`,
    [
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
      e.explorerUrl ?? null,
    ]
  );
  return { ...e, id: Number(row?.id || 1) };
}

export async function markEscrowReleased(
  id: number,
  releaseTxHash?: string,
  releaseExplorerUrl?: string
): Promise<void> {
  await dbRun(
    `UPDATE rabaz_escrows SET status = 'released', release_tx_hash = $1, release_explorer_url = $2 WHERE id = $3`,
    [releaseTxHash ?? null, releaseExplorerUrl ?? null, id]
  );
}

export async function listInvoices(): Promise<InvoiceRecord[]> {
  const countRow = await dbOne("SELECT COUNT(*) as c FROM rabaz_invoices");
  if (Number(countRow?.c || 0) === 0) {
    const now = Math.floor(Date.now() / 1000);
    await dbRun(
      `INSERT INTO rabaz_invoices (id, title, merchant_name, recipient_id, split_recipient_id, split_bps, amount_usd, amount_stroops, escrow_protected, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT DO NOTHING`,
      [
        "RBZ-1042",
        "Brand Identity & Landing Page Sprint",
        "Maya Studio",
        "maya",
        "savings",
        1500,
        12,
        usdToStroops(12),
        true,
        "unpaid",
        now - 3600,
      ]
    );
    await dbRun(
      `INSERT INTO rabaz_invoices (id, title, merchant_name, recipient_id, split_recipient_id, split_bps, amount_usd, amount_stroops, escrow_protected, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT DO NOTHING`,
      [
        "RBZ-1043",
        "API Integration & Deployment",
        "Tunde Dev",
        "tunde",
        "maya",
        2000,
        8,
        usdToStroops(8),
        false,
        "unpaid",
        now - 1800,
      ]
    );
  }

  const rows = await dbAll(
    "SELECT * FROM rabaz_invoices ORDER BY created_at DESC LIMIT 50"
  );
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    merchantName: String(r.merchant_name),
    recipientId: String(r.recipient_id),
    splitRecipientId: r.split_recipient_id
      ? String(r.split_recipient_id)
      : undefined,
    splitBps: Number(r.split_bps),
    amountUsd: Number(r.amount_usd),
    amountStroops: Number(r.amount_stroops),
    escrowProtected: Boolean(r.escrow_protected),
    status: String(r.status) as "unpaid" | "paid" | "escrowed",
    createdAt: Number(r.created_at),
    receiptId: r.receipt_id ? String(r.receipt_id) : undefined,
  }));
}

export async function insertInvoice(inv: InvoiceRecord): Promise<void> {
  await dbRun(
    `INSERT INTO rabaz_invoices (id, title, merchant_name, recipient_id, split_recipient_id, split_bps, amount_usd, amount_stroops, escrow_protected, status, created_at, receipt_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      inv.id,
      inv.title,
      inv.merchantName,
      inv.recipientId,
      inv.splitRecipientId ?? null,
      inv.splitBps,
      inv.amountUsd,
      inv.amountStroops,
      inv.escrowProtected,
      inv.status,
      inv.createdAt,
      inv.receiptId ?? null,
    ]
  );
}

export async function updateInvoiceStatus(
  id: string,
  status: "paid" | "escrowed",
  receiptId: string
): Promise<void> {
  await dbRun(
    "UPDATE rabaz_invoices SET status = $1, receipt_id = $2 WHERE id = $3",
    [status, receiptId, id]
  );
}

export async function nextReceiptId(): Promise<string> {
  const row = await dbOne("SELECT COUNT(*) as c FROM rabaz_receipts");
  return `RCP-${101 + Number(row?.c || 0)}`;
}

export async function saveReceipt(r: ReceiptRecord): Promise<void> {
  await dbRun(
    `INSERT INTO rabaz_receipts (id, on_chain_id, kind, title, amount_usd, amount_ngn, amount_stroops, splits_json, settlement_ms, timestamp, on_chain, tx_hash, explorer_url, mpp_voucher_sig)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) ON CONFLICT DO NOTHING`,
    [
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
      r.onChain,
      r.txHash ?? null,
      r.explorerUrl ?? null,
      r.mppVoucherSig ?? null,
    ]
  );
}

export async function listReceipts(): Promise<ReceiptRecord[]> {
  const rows = await dbAll(
    "SELECT * FROM rabaz_receipts ORDER BY timestamp DESC LIMIT 50"
  );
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

export async function listMilestoneContracts(): Promise<MilestoneContractRecord[]> {
  const rows = await dbAll(
    "SELECT * FROM rabaz_milestone_contracts ORDER BY id DESC LIMIT 50"
  );
  return rows.map((r) => ({
    id: Number(r.id),
    onChainId: r.on_chain_id ? Number(r.on_chain_id) : undefined,
    userId: String(r.user_id),
    title: String(r.title),
    payer: String(r.payer),
    contractorName: String(r.contractor_name),
    contractorAddress: String(r.contractor_address),
    totalUsd: Number(r.total_usd),
    totalNgn: Number(r.total_ngn),
    totalStroops: Number(r.total_stroops),
    milestones: JSON.parse(String(r.milestones_json)) as MilestoneItemRecord[],
    createdAt: Number(r.created_at),
    txHash: r.tx_hash ? String(r.tx_hash) : undefined,
    explorerUrl: r.explorer_url ? String(r.explorer_url) : undefined,
  }));
}

export async function insertMilestoneContract(
  mc: Omit<MilestoneContractRecord, "id">
): Promise<MilestoneContractRecord> {
  const row = await dbOne(
    `INSERT INTO rabaz_milestone_contracts
      (on_chain_id, user_id, title, payer, contractor_name, contractor_address, total_usd, total_ngn, total_stroops, milestones_json, created_at, tx_hash, explorer_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id`,
    [
      mc.onChainId ?? null,
      mc.userId,
      mc.title,
      mc.payer,
      mc.contractorName,
      mc.contractorAddress,
      mc.totalUsd,
      mc.totalNgn,
      String(mc.totalStroops),
      JSON.stringify(mc.milestones),
      mc.createdAt,
      mc.txHash ?? null,
      mc.explorerUrl ?? null,
    ]
  );
  return { ...mc, id: Number(row?.id || 1) };
}

export async function updateMilestoneContractMilestones(
  id: number,
  milestones: MilestoneItemRecord[]
): Promise<void> {
  await dbRun(
    "UPDATE rabaz_milestone_contracts SET milestones_json = $1 WHERE id = $2",
    [JSON.stringify(milestones), id]
  );
}

export async function getPersistedAgentPolicy(
  xlmUsd = 0.12
): Promise<AgentPolicyRecord> {
  const base = getStore().agentPolicy;
  const row = await dbOne(
    "SELECT * FROM rabaz_agent_policies WHERE agent_address = $1",
    [base.agent]
  );
  if (!row) {
    return {
      ...base,
      maxPerTxStroops: Math.round((base.maxPerTxUsd / Math.max(0.01, xlmUsd)) * 10_000_000),
      dailyLimitStroops: Math.round((base.dailyLimitUsd / Math.max(0.01, xlmUsd)) * 10_000_000),
    };
  }
  const maxPerTxUsd = Number(row.max_per_tx_usd);
  const dailyLimitUsd = Number(row.daily_limit_usd);
  return {
    owner: String(row.owner_address),
    agent: String(row.agent_address),
    maxPerTxUsd,
    dailyLimitUsd,
    spentTodayUsd: Number(row.spent_today_usd || 0),
    maxPerTxStroops: Math.round((maxPerTxUsd / Math.max(0.01, xlmUsd)) * 10_000_000),
    dailyLimitStroops: Math.round((dailyLimitUsd / Math.max(0.01, xlmUsd)) * 10_000_000),
    spentTodayStroops: Number(row.spent_today_stroops || 0),
    allowedRecipients: JSON.parse(String(row.allowed_recipients_json || "[]")),
    frozen: Boolean(row.frozen),
    txHash: row.tx_hash ? String(row.tx_hash) : undefined,
  };
}

export async function saveAgentPolicy(policy: AgentPolicyRecord): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await dbRun(
    `INSERT INTO rabaz_agent_policies
      (agent_address, owner_address, max_per_tx_usd, daily_limit_usd, spent_today_usd, spent_today_stroops, allowed_recipients_json, frozen, updated_at, tx_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (agent_address) DO UPDATE SET
      max_per_tx_usd = EXCLUDED.max_per_tx_usd,
      daily_limit_usd = EXCLUDED.daily_limit_usd,
      spent_today_usd = EXCLUDED.spent_today_usd,
      spent_today_stroops = EXCLUDED.spent_today_stroops,
      allowed_recipients_json = EXCLUDED.allowed_recipients_json,
      frozen = EXCLUDED.frozen,
      updated_at = EXCLUDED.updated_at,
      tx_hash = COALESCE(EXCLUDED.tx_hash, rabaz_agent_policies.tx_hash)`,
    [
      policy.agent,
      policy.owner,
      policy.maxPerTxUsd,
      policy.dailyLimitUsd,
      policy.spentTodayUsd,
      policy.spentTodayStroops,
      JSON.stringify(policy.allowedRecipients),
      policy.frozen,
      now,
      policy.txHash ?? null,
    ]
  );
  // Keep in-memory mirror synced too
  const store = getStore();
  store.agentPolicy = { ...policy };
}

export async function listAgentApprovals(): Promise<AgentApprovalRecord[]> {
  const rows = await dbAll(
    "SELECT * FROM rabaz_agent_approvals ORDER BY created_at DESC LIMIT 30"
  );
  return rows.map((r) => ({
    id: String(r.id),
    agentAddress: String(r.agent_address),
    recipientName: String(r.recipient_name),
    recipientAddress: String(r.recipient_address),
    amountUsd: Number(r.amount_usd),
    amountStroops: Number(r.amount_stroops),
    purpose: String(r.purpose),
    riskReason: String(r.risk_reason),
    status: String(r.status) as "pending" | "approved" | "rejected",
    createdAt: Number(r.created_at),
    txHash: r.tx_hash ? String(r.tx_hash) : undefined,
    explorerUrl: r.explorer_url ? String(r.explorer_url) : undefined,
  }));
}

export async function insertAgentApproval(
  item: AgentApprovalRecord
): Promise<AgentApprovalRecord> {
  await dbRun(
    `INSERT INTO rabaz_agent_approvals
      (id, agent_address, recipient_name, recipient_address, amount_usd, amount_stroops, purpose, risk_reason, status, created_at, tx_hash, explorer_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      item.id,
      item.agentAddress,
      item.recipientName,
      item.recipientAddress,
      item.amountUsd,
      item.amountStroops,
      item.purpose,
      item.riskReason,
      item.status,
      item.createdAt,
      item.txHash ?? null,
      item.explorerUrl ?? null,
    ]
  );
  return item;
}

export async function updateAgentApprovalStatus(
  id: string,
  status: "approved" | "rejected",
  txHash?: string,
  explorerUrl?: string
): Promise<void> {
  await dbRun(
    "UPDATE rabaz_agent_approvals SET status = $1, tx_hash = $2, explorer_url = $3 WHERE id = $4",
    [status, txHash ?? null, explorerUrl ?? null, id]
  );
}
