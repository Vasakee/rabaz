export interface Contact {
  id: string;
  name: string;
  handle: string;
  role: string;
  address: string;
}

export interface SplitAllocation {
  recipientId: string;
  recipientName: string;
  address: string;
  bps: number; // 10_000 = 100%
}

export type ParsedVoiceIntent =
  | {
      kind: "split_payment";
      rawText: string;
      amountUsd: number;
      currencyLabel: "USD" | "NGN";
      originalAmount: number;
      splits: SplitAllocation[];
      memo: string;
      summarySpeech: string;
    }
  | {
      kind: "bank_transfer";
      rawText: string;
      amountNgn: number;
      amountUsd: number;
      bankCode: string;
      bankName: string;
      accountNumber: string;
      accountName?: string;
      savingsSplitPct: number;
      summarySpeech: string;
    }
  | {
      kind: "wallet_transfer";
      rawText: string;
      amountUsd: number;
      walletAddress: string;
      savingsSplitPct: number;
      summarySpeech: string;
    }
  | {
      kind: "create_escrow";
      rawText: string;
      amountUsd: number;
      currencyLabel: "USD" | "NGN";
      originalAmount: number;
      recipientId: string;
      recipientName: string;
      splitRecipientId?: string;
      splitRecipientName?: string;
      splitBps: number;
      title: string;
      deadlineHours: number;
      summarySpeech: string;
    }
  | {
      kind: "schedule_payment";
      rawText: string;
      destinationType: "bank" | "wallet";
      recipientName: string;
      bankCode?: string;
      bankName?: string;
      accountNumber?: string;
      walletAddress?: string;
      amountUsd: number;
      amountNgn: number;
      scheduledAt: number;
      scheduledLabel: string;
      cadence: "once" | "daily" | "weekly" | "monthly";
      requireApproval: boolean;
      summarySpeech: string;
    }
  | {
      kind: "toggle_freeze";
      rawText: string;
      frozen: boolean;
      summarySpeech: string;
    }
  | {
      kind: "unknown";
      rawText: string;
      suggestion: string;
    };

export interface EscrowRecord {
  id: number;
  onChainId?: number;
  title: string;
  payer: string;
  recipientName: string;
  recipientAddress: string;
  splitRecipientName?: string;
  splitBps: number;
  amountUsd: number;
  amountStroops: number;
  status: "open" | "released" | "refunded";
  deadline: number;
  createdAt: number;
  txHash?: string;
  explorerUrl?: string;
  releaseTxHash?: string;
  releaseExplorerUrl?: string;
}

export interface InvoiceRecord {
  id: string;
  title: string;
  merchantName: string;
  recipientId: string;
  splitRecipientId?: string;
  splitBps: number;
  amountUsd: number;
  amountStroops: number;
  escrowProtected: boolean;
  status: "unpaid" | "paid" | "escrowed";
  createdAt: number;
  receiptId?: string;
}

export interface AgentPolicyRecord {
  owner: string;
  agent: string;
  maxPerTxUsd: number;
  dailyLimitUsd: number;
  spentTodayUsd: number;
  maxPerTxStroops: number;
  dailyLimitStroops: number;
  spentTodayStroops: number;
  allowedRecipients: string[];
  frozen: boolean;
  txHash?: string;
}

export interface AgentApprovalRecord {
  id: string;
  agentAddress: string;
  recipientName: string;
  recipientAddress: string;
  amountUsd: number;
  amountStroops: number;
  purpose: string;
  riskReason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  txHash?: string;
  explorerUrl?: string;
}

export type AutonomousRuleKind =
  | "idle_yield_sweep"
  | "fx_rate_trigger"
  | "a2a_best_quote";

export interface AutonomousRuleRecord {
  id: string;
  userId: string;
  kind: AutonomousRuleKind;
  name: string;
  targetCurrency?: "NGN" | "KES" | "GHS" | "ZAR";
  targetRate?: number;
  minIdleUsd?: number;
  amountUsd: number;
  recipientId: string;
  active: boolean;
  runCount: number;
  totalMovedUsd: number;
  lastCheckedAt?: number;
  lastOutcome?: string;
  lastTxHash?: string;
  lastExplorerUrl?: string;
  createdAt: number;
}

export interface AutonomousLogRecord {
  id: string;
  ruleId?: string;
  ruleName: string;
  phase: "MONITOR" | "REASON" | "EXECUTE" | "GUARDRAIL";
  decision: "EXECUTED" | "HOLDING" | "REQUIRE_APPROVAL" | "BLOCKED";
  reasoning: string;
  amountUsd?: number;
  txHash?: string;
  explorerUrl?: string;
  createdAt: number;
}

export interface MilestoneItemRecord {
  index: number;
  title: string;
  bps: number;
  pct: number;
  amountUsd: number;
  amountNgn: number;
  amountStroops: number;
  status: "pending" | "paid" | "rejected";
  txHash?: string;
  explorerUrl?: string;
  settledAt?: number;
}

export interface MilestoneContractRecord {
  id: number;
  onChainId?: number;
  userId: string;
  title: string;
  payer: string;
  contractorName: string;
  contractorAddress: string;
  totalUsd: number;
  totalNgn: number;
  totalStroops: number;
  milestones: MilestoneItemRecord[];
  createdAt: number;
  txHash?: string;
  explorerUrl?: string;
}

export interface ReceiptRecord {
  id: string;
  onChainId?: number;
  kind:
    | "split"
    | "escrow_create"
    | "escrow_release"
    | "escrow_refund"
    | "agent_pay"
    | "milestone_create"
    | "milestone_paid"
    | "milestone_rejected";
  title: string;
  amountUsd: number;
  amountNgn: number;
  amountStroops: number;
  splits?: Array<{ name: string; pct: number; amountUsd: number }>;
  settlementMs: number;
  timestamp: number;
  onChain: boolean;
  txHash?: string;
  explorerUrl?: string;
  mppVoucherSig?: string;
}
