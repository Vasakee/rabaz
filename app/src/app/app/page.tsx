"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { MilestoneContractsPanel } from "@/components/MilestoneContractsPanel";
import {
  ArrowDownLeft,
  ArrowRight,
  Bot,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Lock,
  LogOut,
  Mic,
  MicOff,
  MoreHorizontal,
  Play,
  Receipt,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
  Trash2,
  Unlock,
  User,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import type {
  AgentPolicyRecord,
  Contact,
  EscrowRecord,
  InvoiceRecord,
  MilestoneContractRecord,
  ParsedVoiceIntent,
  ReceiptRecord,
} from "@/lib/types";
import { NGN_PER_USD, parseVoiceCommand } from "@/lib/voice-parser";

interface StateResponse {
  mode: "stellar-testnet" | "local-preview";
  contractId: string | null;
  contractExplorerUrl: string | null;
  walletAddress: string;
  walletBalanceXlm: number | null;
  paystackLive: boolean;
  rates: { ngnPerUsd: number; usdPerXlm: number };
  banks: Array<{ code: string; name: string; shortName: string }>;
  contacts: Contact[];
  escrows: EscrowRecord[];
  milestoneContracts?: MilestoneContractRecord[];
  invoices: InvoiceRecord[];
  agentPolicy: AgentPolicyRecord;
  receipts: ReceiptRecord[];
}

interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  stellarAddress: string;
}

interface ScheduledPayment {
  id: string;
  title: string;
  destinationType: "bank" | "wallet";
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  walletAddress?: string;
  amountUsd: number;
  amountNgn: number;
  cadence: "once" | "daily" | "weekly" | "monthly";
  nextRunAt: number;
  runCount: number;
  requireApproval: boolean;
  status: "scheduled" | "awaiting_approval" | "completed" | "declined" | "paused";
  active: boolean;
  lastExplorerUrl?: string;
}

type TabKey =
  | "voice"
  | "send"
  | "receive"
  | "schedules"
  | "escrow"
  | "invoices"
  | "agents"
  | "receipts";

const SAMPLE_VOICE_COMMANDS = [
  "Schedule 10 dollars to Tunde in 15 seconds",
  "Send 15000 naira to OPay 8031234568",
  "Send 25 dollars to Tunde, split 20 percent to savings",
  "Escrow 40 dollars for Maya for landing page design",
];

function formatUsd(n: number): string {
  return `$${n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatNgn(usd: number): string {
  return `₦${Math.round(usd * NGN_PER_USD).toLocaleString()}`;
}

export default function RabazHome() {
  const [state, setState] = useState<StateResponse | null>(null);
  const [tab, setTab] = useState<TabKey>("voice");
  const [escrowSubTab, setEscrowSubTab] = useState<"milestones" | "single">("milestones");
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
    explorerUrl?: string;
  } | null>(null);

  // Voice & Chat Pay state
  const [inputMode, setInputMode] = useState<"type" | "voice">("type");
  const [listening, setListening] = useState(false);
  const [voiceReadback, setVoiceReadback] = useState(true);
  const [transcript, setTranscript] = useState("");
  const [parsedIntent, setParsedIntent] = useState<ParsedVoiceIntent | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  // Escrow builder form
  const [escrowRecipient, setEscrowRecipient] = useState("maya");
  const [escrowSplitRecipient, setEscrowSplitRecipient] = useState("savings");
  const [escrowSplitPct, setEscrowSplitPct] = useState(15);
  const [escrowAmount, setEscrowAmount] = useState(20);
  const [escrowTitle, setEscrowTitle] = useState("Product Design Milestone");

  // Invoice builder form
  const [invTitle, setInvTitle] = useState("Smart Contract Audit & Frontend");
  const [invAmount, setInvAmount] = useState(15);
  const [invRecipient, setInvRecipient] = useState("tunde");
  const [invSplitPct, setInvSplitPct] = useState(20);
  const [invEscrow, setInvEscrow] = useState(true);

  // Agent playground
  const [agentResponse, setAgentResponse] = useState<string | null>(null);

  // Fintech Send Money state (Nigerian Bank OR Any Stellar Wallet G...)
  const [sendMode, setSendMode] = useState<"bank" | "wallet">("bank");
  const [bankCode, setBankCode] = useState("999992"); // OPay
  const [accountNumber, setAccountNumber] = useState("8031234568");
  const [resolvedBank, setResolvedBank] = useState<{
    accountName: string;
    bankName: string;
    mode: string;
  } | null>(null);
  const [resolvingBank, setResolvingBank] = useState(false);
  const [bankAmountNgn, setBankAmountNgn] = useState(15000);
  const [walletDest, setWalletDest] = useState("");
  const [walletAmountUsd, setWalletAmountUsd] = useState(5);
  const [sendSavingsPct, setSendSavingsPct] = useState(10);
  const [sendNarration, setSendNarration] = useState("Transfer via rabaz");

  // Auth & Account Protection state (email-only)
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  // Scheduled Payments state (exact date/time + human-in-the-loop approval)
  const [schedules, setSchedules] = useState<ScheduledPayment[]>([]);
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));
  const [schedTitle, setSchedTitle] = useState("Allowance to Tunde");
  const [schedType, setSchedType] = useState<"bank" | "wallet">("bank");
  const [schedBankCode, setSchedBankCode] = useState("999992");
  const [schedAccount, setSchedAccount] = useState("8031234568");
  const [schedWallet, setSchedWallet] = useState("");
  const [schedAmountNgn, setSchedAmountNgn] = useState(10000);
  const [schedAmountUsd, setSchedAmountUsd] = useState(10);
  const [schedCadence, setSchedCadence] = useState<"once" | "daily" | "weekly" | "monthly">("once");
  const [schedDateTime, setSchedDateTime] = useState("");
  const [schedRequireApproval, setSchedRequireApproval] = useState(true);

  // Receive Money state (100% live Horizon Testnet — zero fake virtual accounts)
  const [receiveData, setReceiveData] = useState<{
    address: string;
    incoming: Array<{
      id: string;
      from: string;
      amountXlm: string;
      asset: string;
      createdAt: string;
      txHash: string;
      explorerUrl: string;
    }>;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [reqAmountUsd, setReqAmountUsd] = useState(5);
  const [reqMemo, setReqMemo] = useState("Payment via rabaz");
  const [bankResolveError, setBankResolveError] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    try {
      const [stateRes, authRes, schedRes, recvRes] = await Promise.all([
        fetch("/api/state", { cache: "no-store" }),
        fetch("/api/auth", { cache: "no-store" }),
        fetch("/api/schedules", { cache: "no-store" }),
        fetch("/api/receive", { cache: "no-store" }),
      ]);
      const data = (await stateRes.json()) as StateResponse;
      const authData = (await authRes.json()) as { user: PublicUser | null };
      const schedData = (await schedRes.json()) as { schedules: ScheduledPayment[] };
      const recvData = await recvRes.json();
      setState(data);
      setUser(authData.user);
      setSchedules(schedData.schedules || []);
      setReceiveData(recvData);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    loadState();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const initialTab = params.get("tab") as TabKey | null;
      const valid: TabKey[] = [
        "voice",
        "send",
        "receive",
        "schedules",
        "escrow",
        "invoices",
        "agents",
        "receipts",
      ];
      if (initialTab && valid.includes(initialTab)) {
        setTab(initialTab);
      }
      if (params.get("auth") === "1") {
        fetch("/api/auth", { cache: "no-store" })
          .then((r) => r.json())
          .then((d: { user?: PublicUser | null }) => {
            if (!d.user) setAuthModalOpen(true);
          })
          .catch(() => setAuthModalOpen(true));
      }
      // Real Payment Request Link support: /app?payTo=G...&amount=5&memo=...
      const payTo = params.get("payTo");
      if (payTo && payTo.startsWith("G")) {
        setTab("send");
        setSendMode("wallet");
        setWalletDest(payTo);
        const amt = Number(params.get("amount"));
        if (!Number.isNaN(amt) && amt > 0) setWalletAmountUsd(amt);
        const memo = params.get("memo");
        if (memo) setSendNarration(memo);
      }
    }
  }, [loadState]);

  // Live 1-second ticker: wakes the agent and asks for permission the exact second a schedule arrives!
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Math.floor(Date.now() / 1000);
      setNowSec(current);
      const due = schedules.some(
        (s) => s.active && s.status === "scheduled" && s.nextRunAt <= current
      );
      if (due) {
        loadState();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [schedules, loadState]);

  function speakText(text: string) {
    if (!voiceReadback || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  }

  async function evaluateTranscript(text: string, mode: "type" | "voice" = inputMode) {
    setTranscript(text);
    if (!state) return;
    const intent = parseVoiceCommand(text, state.contacts);

    // Always resolve & confirm Nigerian bank account holder details before sending!
    if (intent.kind === "bank_transfer") {
      setBusy(true);
      setBanner(null);
      try {
        const res = await fetch("/api/banks/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bankCode: intent.bankCode,
            accountNumber: intent.accountNumber,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setBanner({
            type: "error",
            text: data.error || "Could not verify this bank account.",
          });
          return;
        }
        const verifiedIntent: ParsedVoiceIntent = {
          ...intent,
          accountName: data.accountName,
        };
        setParsedIntent(verifiedIntent);
        if (mode === "voice") {
          speakText(
            `Account verified as ${data.accountName} at ${intent.bankName}. Ready to send ${intent.amountNgn.toLocaleString()} naira. Tap confirm to complete.`
          );
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === "type") {
      // Non-bank typed commands execute directly — no extra voice preview step!
      if (intent.kind === "unknown") {
        setBanner({ type: "error", text: intent.suggestion });
        return;
      }
      setParsedIntent(null);
      void executeIntent(intent, false);
      return;
    }
    // Voice mode shows the "Know Before You Pay" preview so user confirms speech recognition
    setParsedIntent(intent);
    if (intent.kind !== "unknown") {
      speakText(intent.summarySpeech);
    }
  }

  function startVoiceCapture() {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setBanner({
        type: "error",
        text: "Your browser does not support Web Speech API—type a command or tap a sample chip below!",
      });
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    setBanner(null);
    const rec = new SR();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.onresult = (event) => {
      let full = "";
      for (let i = 0; i < event.results.length; i++) {
        full += event.results[i][0].transcript;
      }
      setTranscript(full);
      if (state) {
        const intent = parseVoiceCommand(full, state.contacts);
        setParsedIntent(intent);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function executeIntent(intent: ParsedVoiceIntent, withSpeech = true) {
    if (intent.kind === "unknown") return;
    setBusy(true);
    setBanner(null);
    try {
      if (intent.kind === "split_payment") {
        const res = await fetch("/api/split", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amountUsd: intent.amountUsd,
            splits: intent.splits.map((s) => ({
              recipientId: s.recipientId,
              bps: s.bps,
            })),
            memo: intent.memo,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text: `Settled ${formatUsd(intent.amountUsd)} (${formatNgn(intent.amountUsd)}) atomically in ${(data.receipt.settlementMs / 1000).toFixed(2)}s · Receipt ${data.receipt.id}`,
          explorerUrl: data.receipt.explorerUrl,
        });
        if (withSpeech) speakText("Payment settled on Stellar.");
        setParsedIntent(null);
        setTranscript("");
      } else if (intent.kind === "create_escrow") {
        const res = await fetch("/api/escrow", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipientId: intent.recipientId,
            splitRecipientId: intent.splitRecipientId,
            splitBps: intent.splitBps,
            amountUsd: intent.amountUsd,
            title: intent.title,
            deadlineHours: intent.deadlineHours,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text: `Locked ${formatUsd(intent.amountUsd)} in Soroban Smart Escrow #${data.escrow.id} for ${intent.recipientName}.`,
          explorerUrl: data.receipt.explorerUrl,
        });
        if (withSpeech) speakText("Escrow locked on Stellar.");
        setParsedIntent(null);
        setTranscript("");
      } else if (intent.kind === "bank_transfer") {
        const res = await fetch("/api/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destinationType: "bank",
            bankCode: intent.bankCode,
            accountNumber: intent.accountNumber,
            accountName: intent.accountName,
            amountNgn: intent.amountNgn,
            savingsSplitPct: intent.savingsSplitPct,
            narration: intent.rawText,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text:
            data.bankPayout.mode === "paystack-starter-verified"
              ? `Testnet settled ₦${data.bankPayout.amountNgn.toLocaleString()} for ${data.bankPayout.accountName} (${data.bankPayout.bankName}) · Ref ${data.bankPayout.nipReference} · Note: Testnet XLM only — no real Naira is credited to the bank account.`
              : `Sent ₦${data.bankPayout.amountNgn.toLocaleString()} to ${data.bankPayout.accountName} (${data.bankPayout.bankName}) · Ref ${data.bankPayout.nipReference} · Receipt ${data.receipt.id}`,
          explorerUrl: data.receipt.explorerUrl,
        });
        if (withSpeech) speakText("Testnet bank flow settled on Stellar.");
        setParsedIntent(null);
        setTranscript("");
        setTimeout(() => void loadState(), 2500);
      } else if (intent.kind === "wallet_transfer") {
        const res = await fetch("/api/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destinationType: "wallet",
            walletAddress: intent.walletAddress,
            amountUsd: intent.amountUsd,
            savingsSplitPct: intent.savingsSplitPct,
            narration: intent.rawText,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text: `Sent ${formatUsd(intent.amountUsd)} to ${intent.walletAddress.slice(0, 6)}…${intent.walletAddress.slice(-6)} · Receipt ${data.receipt.id}`,
          explorerUrl: data.receipt.explorerUrl,
        });
        if (withSpeech) speakText("Wallet transfer settled on Stellar.");
        setParsedIntent(null);
        setTranscript("");
      } else if (intent.kind === "schedule_payment") {
        const res = await fetch("/api/schedules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `Agent: ${intent.rawText.slice(0, 55)}`,
            destinationType: intent.destinationType,
            bankCode: intent.bankCode,
            accountNumber: intent.accountNumber,
            walletAddress: intent.walletAddress,
            amountUsd: intent.amountUsd,
            amountNgn: intent.amountNgn,
            cadence: intent.cadence,
            scheduledAt: intent.scheduledAt,
            requireApproval: intent.requireApproval,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not schedule payment");
        setBanner({
          type: "success",
          text: `Scheduled for ${intent.scheduledLabel}! When the time arrives, your rabaz agent will ask for your permission before sending.`,
        });
        if (withSpeech) {
          speakText(
            `Scheduled. I will ask for your permission ${intent.scheduledLabel} before sending.`
          );
        }
        setParsedIntent(null);
        setTranscript("");
      } else if (intent.kind === "toggle_freeze") {
        const res = await fetch("/api/agent/freeze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ frozen: intent.frozen }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text: intent.frozen
            ? "Kill-Switch activated: AI Agent frozen on-chain."
            : "AI Agent unfrozen and ready.",
          explorerUrl: data.explorerUrl,
        });
        if (withSpeech) speakText(intent.frozen ? "Agent frozen." : "Agent unfrozen.");
        setParsedIntent(null);
        setTranscript("");
      }
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function confirmVoiceIntent() {
    if (!parsedIntent || parsedIntent.kind === "unknown") return;
    await executeIntent(parsedIntent, true);
  }

  async function handleCreateEscrow(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/escrow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: escrowRecipient,
          splitRecipientId: escrowSplitRecipient,
          splitBps: escrowSplitPct * 100,
          amountUsd: escrowAmount,
          title: escrowTitle,
          deadlineHours: 48,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setBanner({
        type: "success",
        text: `Escrow #${data.escrow.id} locked (${formatUsd(escrowAmount)}) on Stellar.`,
        explorerUrl: data.receipt.explorerUrl,
      });
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReleaseEscrow(escrowId: number) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/escrow", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escrowId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setBanner({
        type: "success",
        text: `Escrow #${escrowId} released and split atomically · Receipt ${data.receipt.id}`,
        explorerUrl: data.receipt.explorerUrl,
      });
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: invTitle,
          amountUsd: invAmount,
          recipientId: invRecipient,
          splitRecipientId: "savings",
          splitBps: invSplitPct * 100,
          escrowProtected: invEscrow,
        }),
      });
      await loadState();
    } finally {
      setBusy(false);
    }
  }

  async function handlePayInvoice(inv: InvoiceRecord) {
    setBusy(true);
    setBanner(null);
    try {
      if (inv.escrowProtected) {
        const res = await fetch("/api/escrow", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipientId: inv.recipientId,
            splitRecipientId: inv.splitRecipientId || "savings",
            splitBps: inv.splitBps,
            amountUsd: inv.amountUsd,
            title: `${inv.id}: ${inv.title}`,
            invoiceId: inv.id,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text: `Invoice ${inv.id} funded into Smart Escrow #${data.escrow.id}. Approve delivery in Split & Escrow to release!`,
          explorerUrl: data.receipt.explorerUrl,
        });
      } else {
        const splits =
          inv.splitBps > 0 && inv.splitRecipientId
            ? [
                { recipientId: inv.recipientId, bps: 10_000 - inv.splitBps },
                { recipientId: inv.splitRecipientId, bps: inv.splitBps },
              ]
            : [{ recipientId: inv.recipientId, bps: 10_000 }];
        const res = await fetch("/api/split", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amountUsd: inv.amountUsd,
            splits,
            memo: `Invoice ${inv.id}: ${inv.title}`,
            invoiceId: inv.id,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setBanner({
          type: "success",
          text: `Invoice ${inv.id} paid & split atomically · Receipt ${data.receipt.id}`,
          explorerUrl: data.receipt.explorerUrl,
        });
      }
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function runAgentPay(opts: {
    amountUsd: number;
    recipientId: string;
    purpose: string;
    simulateUnapproved?: boolean;
  }) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/agent/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = await res.json();
      setAgentResponse(
        `HTTP ${res.status} ${res.ok ? "OK" : "Payment Required (Blocked)"}\n` +
          JSON.stringify(data, null, 2)
      );
      if (res.ok) {
        setBanner({
          type: "success",
          text: `AI Agent paid ${formatUsd(opts.amountUsd)} via MPP + SpendGuard · Receipt ${data.receipt.id}`,
          explorerUrl: data.receipt.explorerUrl,
        });
      } else {
        setBanner({
          type: "error",
          text: `[${data.code}] ${data.error}`,
        });
      }
      await loadState();
    } finally {
      setBusy(false);
    }
  }

  async function toggleAgentFreeze() {
    if (!state) return;
    setBusy(true);
    try {
      await fetch("/api/agent/freeze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ frozen: !state.agentPolicy.frozen }),
      });
      await loadState();
    } finally {
      setBusy(false);
    }
  }

  async function resolveBankAccount(code: string, acct: string) {
    const clean = acct.replace(/\D/g, "");
    if (clean.length !== 10) {
      setResolvedBank(null);
      setBankResolveError(null);
      return;
    }
    setResolvingBank(true);
    setBankResolveError(null);
    try {
      const res = await fetch("/api/banks/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankCode: code, accountNumber: clean }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setResolvedBank({
          accountName: data.accountName,
          bankName: data.bankName,
          mode: data.mode,
        });
      } else {
        setResolvedBank(null);
        setBankResolveError(data.error || "Account could not be verified.");
      }
    } finally {
      setResolvingBank(false);
    }
  }

  useEffect(() => {
    if (sendMode === "bank" && accountNumber.replace(/\D/g, "").length === 10) {
      resolveBankAccount(bankCode, accountNumber);
    }
  }, [sendMode, bankCode, accountNumber]);

  async function handleFintechSend(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const payload =
        sendMode === "bank"
          ? {
              destinationType: "bank",
              bankCode,
              accountNumber,
              accountName: resolvedBank?.accountName,
              amountNgn: bankAmountNgn,
              savingsSplitPct: sendSavingsPct,
              narration: sendNarration,
            }
          : {
              destinationType: "wallet",
              walletAddress: walletDest.trim(),
              amountUsd: walletAmountUsd,
              savingsSplitPct: sendSavingsPct,
              narration: sendNarration,
            };

      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Transfer failed");

      setBanner({
        type: "success",
        text:
          sendMode === "bank"
            ? data.bankPayout.mode === "paystack-starter-verified"
              ? `Testnet settled ₦${data.bankPayout.amountNgn.toLocaleString()} for ${data.bankPayout.accountName} (${data.bankPayout.bankName}) · Ref ${data.bankPayout.nipReference} · Note: Testnet XLM only — no real Naira is credited to the bank account.`
              : `Sent ₦${data.bankPayout.amountNgn.toLocaleString()} to ${data.bankPayout.accountName} (${data.bankPayout.bankName}) · Ref ${data.bankPayout.nipReference} · Receipt ${data.receipt.id}`
            : `Sent ${formatUsd(walletAmountUsd)} to Stellar wallet ${walletDest.slice(0, 6)}…${walletDest.slice(-6)} · Receipt ${data.receipt.id}`,
        explorerUrl: data.receipt.explorerUrl,
      });
      await loadState();
      setTimeout(() => void loadState(), 2500);
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "email",
          email: authEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Please enter a valid email address.");
        return;
      }
      setUser(data.user);
      setAuthModalOpen(false);
      if (typeof window !== "undefined" && window.location.search.includes("auth=1")) {
        window.history.replaceState({}, "", "/app");
      }
      setBanner({
        type: "success",
        text: data.isNew
          ? `Welcome to rabaz, ${data.user.fullName}! Your protected account is ready.`
          : `Welcome back, ${data.user.fullName}!`,
      });
      await loadState();
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoLogin() {
    setAuthError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "demo" }),
      });
      const data = await res.json();
      if (res.ok) {
        setUser(data.user);
        setAuthModalOpen(false);
        if (typeof window !== "undefined" && window.location.search.includes("auth=1")) {
          window.history.replaceState({}, "", "/app");
        }
        setBanner({
          type: "success",
          text: `Signed in as ${data.user.fullName} (demo@rabaz.xyz).`,
        });
        await loadState();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth", { method: "DELETE" });
    setUser(null);
    setBanner({ type: "success", text: "Signed out of rabaz." });
    await loadState();
  }

  async function handleCreateSchedule(e: React.FormEvent, quickDelaySec?: number) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const scheduledAt = quickDelaySec
        ? Math.floor(Date.now() / 1000) + quickDelaySec
        : schedDateTime
          ? Math.floor(new Date(schedDateTime).getTime() / 1000)
          : Math.floor(Date.now() / 1000) + 60;

      const res = await fetch("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          schedType === "bank"
            ? {
                title: schedTitle,
                destinationType: "bank",
                bankCode: schedBankCode,
                accountNumber: schedAccount,
                amountNgn: schedAmountNgn,
                cadence: schedCadence,
                scheduledAt,
                requireApproval: schedRequireApproval,
              }
            : {
                title: schedTitle,
                destinationType: "wallet",
                walletAddress: schedWallet.trim() || state?.contacts[0]?.address,
                amountUsd: schedAmountUsd,
                cadence: schedCadence,
                scheduledAt,
                requireApproval: schedRequireApproval,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create schedule");
      setBanner({
        type: "success",
        text: quickDelaySec
          ? `Scheduled "${data.schedule.title}" for ${quickDelaySec}s from now! Watch the countdown — your agent will ask for your permission when it hits 0.`
          : `Scheduled "${data.schedule.title}" — your agent will ask for your permission at the scheduled time.`,
      });
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleScheduleAction(
    id: string,
    action: "toggle" | "execute" | "approve" | "decline" | "trigger_now"
  ) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/schedules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Schedule action failed");
      if (action === "approve" || action === "execute") {
        setBanner({
          type: "success",
          text: `Permission granted! Agent settled "${data.schedule.title}" on Stellar Testnet · Receipt ${data.receipt.id}`,
          explorerUrl: data.receipt.explorerUrl,
        });
        speakText("Permission granted. Payment settled on Stellar.");
      } else if (action === "decline") {
        setBanner({
          type: "success",
          text: `Declined "${data.schedule.title}" — your agent stood down and zero funds were moved.`,
        });
      }
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteSchedule(id: string) {
    await fetch(`/api/schedules?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadState();
  }

  function formatCountdown(targetSec: number): string {
    const diff = targetSec - nowSec;
    if (diff <= 0) return "Time reached";
    if (diff < 60) return `in ${diff}s`;
    if (diff < 3600) {
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      return `in ${m}m ${s}s`;
    }
    const hrs = Math.floor(diff / 3600);
    if (hrs < 48) return `in ${hrs}h`;
    return `in ${Math.floor(hrs / 24)}d`;
  }

  const awaitingSchedules = schedules.filter((s) => s.status === "awaiting_approval");

  function copyValue(key: string, text: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  }

  async function handleFriendbotTopUp() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/receive", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Friendbot request failed");
      setBanner({
        type: "success",
        text: `Funded ${data.address.slice(0, 8)}… with 10,000 Testnet XLM via Stellar Friendbot!`,
      });
      await loadState();
      setTimeout(() => void loadState(), 2500);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  }

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: "voice", label: "Chat & Voice", icon: <Mic className="h-3.5 w-3.5" /> },
    { key: "send", label: "Send", icon: <Send className="h-3.5 w-3.5" /> },
    { key: "receive", label: "Receive", icon: <ArrowDownLeft className="h-3.5 w-3.5" /> },
    { key: "schedules", label: "Schedules", icon: <CalendarClock className="h-3.5 w-3.5" /> },
    { key: "escrow", label: "Escrow", icon: <Split className="h-3.5 w-3.5" /> },
    { key: "invoices", label: "Invoices", icon: <FileText className="h-3.5 w-3.5" /> },
    { key: "agents", label: "AI Agents", icon: <Bot className="h-3.5 w-3.5" /> },
    { key: "receipts", label: "Receipts", icon: <Receipt className="h-3.5 w-3.5" /> },
  ];

  const agentSpentPct = state
    ? Math.min(
        100,
        Math.round(
          (state.agentPolicy.spentTodayStroops /
            Math.max(1, state.agentPolicy.dailyLimitStroops)) *
            100
        )
      )
    : 0;

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-[#0a0f1e]">
      {/* CLEAN FINTECH HEADER (2-TIER: SLIM TOP BAR + BREATHABLE TAB STRIP) */}
      <header className="sticky top-0 z-30 border-b border-[#e2e8f0] bg-white/95 backdrop-blur-md">
        {/* Top Row: Brand + 3 Clean Controls */}
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-1.5 text-lg font-bold tracking-tight text-[#0f172a] sm:text-xl"
          >
            <span>rabaz</span>
            <span className="h-2 w-2 rounded-xs bg-[#047857]" />
          </Link>

          <div className="flex items-center gap-2 text-xs sm:gap-2.5">
            {/* Combined Live Balance + Network Status Pill (links to Contract on Stellar Expert) */}
            {state?.walletBalanceXlm !== null && state?.walletBalanceXlm !== undefined && (
              <a
                href={state.contractExplorerUrl || "#"}
                target="_blank"
                rel="noreferrer"
                title={`Live Stellar Testnet · ${state.walletBalanceXlm.toFixed(2)} XLM · Click to inspect rabaz-core contract`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-[#f4f6fb] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#0a0f1e] tabular-nums transition hover:border-[#047857] sm:gap-2 sm:px-3"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span>
                  {formatUsd(state.walletBalanceXlm * (state.rates?.usdPerXlm || 0.25))}
                </span>
                <span className="hidden text-[11px] font-normal text-neutral-500 sm:inline">
                  ({state.walletBalanceXlm.toLocaleString(undefined, { maximumFractionDigits: 1 })} XLM · Testnet)
                </span>
              </a>
            )}

            <ThemeToggle />

            {user ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-[#f4f6fb] py-1 pl-2 pr-1 text-xs sm:pl-2.5 sm:pr-1.5">
                <User className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden max-w-[110px] truncate font-semibold text-[#0a0f1e] sm:inline">
                  {user.fullName}
                </span>
                <button
                  onClick={handleLogout}
                  title="Sign out"
                  className="rounded-md p-1 text-neutral-400 hover:bg-neutral-200/60 hover:text-[#0a0f1e]"
                >
                  <LogOut className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#065f46] sm:px-3.5"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Bottom Row: Clean Horizontal Tab Strip (Desktop & Tablet) */}
        <div className="mx-auto hidden max-w-6xl overflow-x-auto no-scrollbar px-6 md:block">
          <nav className="flex items-center gap-1">
            {navItems.map((item) => (
              <button
                key={item.key}
                onClick={() => setTab(item.key)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
                  tab === item.key
                    ? "border-[#047857] text-[#0a0f1e]"
                    : "border-transparent text-neutral-500 hover:text-[#0a0f1e]"
                }`}
              >
                {item.icon}
                {item.label}
                {item.key === "schedules" && awaitingSchedules.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-black">
                    {awaitingSchedules.length}
                  </span>
                )}
                {item.key === "receipts" && state && state.receipts.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-[#047857] px-1.5 py-0.2 text-[10px] font-semibold text-white">
                    {state.receipts.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-5 sm:px-6 sm:pt-8 md:pb-10">
        {/* LIVE AGENT PERMISSION REQUEST BANNER (HUMAN-IN-THE-LOOP) */}
        {awaitingSchedules.length > 0 && (
          <div className="mb-6 space-y-3">
            {awaitingSchedules.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#047857] bg-[#0f172a] p-5 text-white shadow-lg"
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#047857] text-white">
                    <Bot className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        Agent Asking Permission
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">{req.id}</span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-white">
                      Scheduled time reached: “{req.title}”
                    </div>
                    <div className="mt-0.5 text-xs text-slate-300">
                      Ready to send{" "}
                      <strong className="text-emerald-300">
                        ₦{req.amountNgn.toLocaleString()} ({formatUsd(req.amountUsd)})
                      </strong>{" "}
                      to{" "}
                      <strong>
                        {req.destinationType === "bank"
                          ? `${req.bankName} · ${req.accountNumber} (${req.accountName})`
                          : `${req.walletAddress?.slice(0, 8)}…${req.walletAddress?.slice(-6)}`}
                      </strong>
                      . Nothing leaves your wallet until you approve.
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => handleScheduleAction(req.id, "approve")}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-600 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {busy ? "Settling…" : "Approve & Pay on Stellar"}
                  </button>
                  <button
                    onClick={() => handleScheduleAction(req.id, "decline")}
                    disabled={busy}
                    className="rounded-xl border border-slate-600 bg-transparent px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-white hover:text-white"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* GLOBAL STATUS BANNER */}
        {banner && (
          <div
            className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
              banner.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                : "border-rose-200 bg-rose-50 text-rose-950"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {banner.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span className="font-medium">{banner.text}</span>
            </div>
            {banner.explorerUrl && (
              <a
                href={banner.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-700 shadow-xs hover:bg-emerald-100"
              >
                Inspect on Stellar Expert <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}

        {/* TAB 1: VOICE-TO-PAY STUDIO */}
        {tab === "voice" && (
          <div className="space-y-6 sm:space-y-8">
            <section className="grid items-center gap-6 rounded-2xl border border-[#e2e8f0] bg-white p-5 sm:p-7 lg:grid-cols-12 lg:gap-8 lg:p-10">
              <div className="space-y-4 sm:space-y-5 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="inline-flex rounded-xl border border-[#e2e8f0] bg-[#eef2f9] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setInputMode("type")}
                      className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                        inputMode === "type"
                          ? "bg-[#047857] text-white"
                          : "text-neutral-600 hover:text-[#0a0f1e]"
                      }`}
                    >
                      Type to Pay
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMode("voice")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold transition ${
                        inputMode === "voice"
                          ? "bg-[#047857] text-white"
                          : "text-neutral-600 hover:text-[#0a0f1e]"
                      }`}
                    >
                      <Mic className="h-3.5 w-3.5" /> Voice to Pay
                    </button>
                  </div>
                </div>

                <h1 className="text-2xl font-bold leading-[1.12] tracking-tight text-[#0a0f1e] sm:text-4xl lg:text-5xl">
                  Type it or say it.
                  <br />
                  Settle in 5 seconds.
                </h1>

                <p className="max-w-xl text-sm leading-relaxed text-neutral-600 sm:text-base">
                  Send to Nigerian banks or Stellar wallets in USD or Naira, auto-split payouts, or
                  lock milestone contracts in Soroban escrow.
                </p>

                {/* Voice + Text Input Bar */}
                <div className="rounded-2xl border border-[#cbd5e1] bg-[#f4f6fb] p-2 focus-within:border-[#0a0f1e]">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={transcript}
                      onChange={(e) => setTranscript(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && transcript.trim()) {
                          evaluateTranscript(transcript);
                        }
                      }}
                      placeholder='Try: "Send 25 dollars to Tunde, split 20 percent to savings"'
                      className="w-full bg-transparent px-3 py-2 text-sm text-[#0a0f1e] placeholder-neutral-400 focus:outline-none"
                    />
                    <button
                      onClick={() => evaluateTranscript(transcript, inputMode)}
                      disabled={!transcript.trim() || busy}
                      className="shrink-0 rounded-xl bg-[#047857] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#065f46] disabled:opacity-40"
                    >
                      {busy
                        ? "Settling…"
                        : inputMode === "type"
                          ? "Run"
                          : "Preview Voice"}
                    </button>
                  </div>
                </div>

                {/* 1-Click Sample Voice Chips */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-neutral-500">
                    <span>
                      {inputMode === "type"
                        ? "Tap a sample command to run:"
                        : "Tap to preview a voice command:"}
                    </span>
                    {inputMode === "voice" && (
                      <button
                        onClick={() => setVoiceReadback((v) => !v)}
                        className="inline-flex items-center gap-1 font-medium text-neutral-600 hover:text-[#0a0f1e]"
                      >
                        {voiceReadback ? (
                          <>
                            <Volume2 className="h-3.5 w-3.5 text-emerald-600" /> Voice readback on
                          </>
                        ) : (
                          <>
                            <VolumeX className="h-3.5 w-3.5" /> Muted
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap sm:overflow-visible">
                    {SAMPLE_VOICE_COMMANDS.map((cmd) => (
                      <button
                        key={cmd}
                        onClick={() => evaluateTranscript(cmd)}
                        className="shrink-0 rounded-full border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:border-[#0a0f1e] hover:bg-white sm:shrink"
                      >
                        “{cmd}”
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Tactile Microphone Orb OR "Know Before You Pay" Confirmation Card */}
              <div className="lg:col-span-5">
                {!parsedIntent ? (
                  inputMode === "voice" ? (
                    <div className="flex flex-col items-center justify-center rounded-3xl border border-[#e2e8f0] bg-[#f4f6fb] p-10 text-center">
                      <div className="relative">
                        {listening && (
                          <>
                            <span className="voice-ring absolute inset-0 rounded-full bg-emerald-400" />
                            <span
                              className="voice-ring absolute inset-0 rounded-full bg-emerald-400"
                              style={{ animationDelay: "0.5s" }}
                            />
                          </>
                        )}
                        <button
                          onClick={startVoiceCapture}
                          className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition active:scale-95 ${
                            listening
                              ? "bg-emerald-600 text-white"
                              : "bg-[#0a0f1e] text-white hover:bg-neutral-800"
                          }`}
                          aria-label="Start Voice-to-Pay"
                        >
                          {listening ? (
                            <MicOff className="h-9 w-9" />
                          ) : (
                            <Mic className="h-9 w-9" />
                          )}
                        </button>
                      </div>
                      <div className="mt-5 text-sm font-semibold text-[#0a0f1e]">
                        {listening ? "Listening… speak your payment" : "Tap to speak a payment"}
                      </div>
                      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-neutral-500">
                        Nothing executes until you review and confirm the live quote, split breakdown,
                        and Soroban safety check.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col justify-between rounded-3xl border border-[#e2e8f0] bg-[#f4f6fb] p-7">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                          Type, Speak, or Use Full Form
                        </span>
                        <h3 className="mt-2 text-lg font-bold text-[#0a0f1e]">
                          Your money, your input style.
                        </h3>
                        <ul className="mt-3 space-y-2 text-xs text-neutral-600">
                          <li className="flex items-center gap-2">
                            <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                            Type a Nigerian bank transfer (e.g., OPay + 10-digit NUBAN)
                          </li>
                          <li className="flex items-center gap-2">
                            <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                            Paste any Stellar <code>G...</code> wallet address
                          </li>
                          <li className="flex items-center gap-2">
                            <Split className="h-3.5 w-3.5 text-emerald-600" />
                            Add automatic splits or Soroban escrow in plain English
                          </li>
                        </ul>
                      </div>
                      <div className="mt-6 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setTab("send")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a0f1e] px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800"
                        >
                          <Send className="h-3.5 w-3.5" /> Open Send Money Form
                        </button>
                        <button
                          type="button"
                          onClick={() => setInputMode("voice")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#cbd5e1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0a0f1e] hover:border-[#0a0f1e]"
                        >
                          <Mic className="h-3.5 w-3.5" /> Switch to Voice
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <div className="rounded-3xl border border-[#0a0f1e] bg-white p-6 shadow-xl">
                    <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                        Know Before You Pay
                      </span>
                      <button
                        onClick={() => setParsedIntent(null)}
                        className="text-xs font-medium text-neutral-400 hover:text-[#0a0f1e]"
                      >
                        Cancel
                      </button>
                    </div>

                    {parsedIntent.kind === "unknown" ? (
                      <div className="py-5 text-sm text-neutral-600">
                        <p className="font-medium text-[#0a0f1e]">
                          Didn’t catch a payment amount.
                        </p>
                        <p className="mt-1 text-xs">{parsedIntent.suggestion}</p>
                      </div>
                    ) : parsedIntent.kind === "toggle_freeze" ? (
                      <div className="space-y-4 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                            {parsedIntent.frozen ? (
                              <Lock className="h-5 w-5" />
                            ) : (
                              <Unlock className="h-5 w-5 text-emerald-600" />
                            )}
                          </div>
                          <div>
                            <div className="text-base font-bold">
                              {parsedIntent.frozen
                                ? "Freeze AI Agent"
                                : "Unfreeze AI Agent"}
                            </div>
                            <div className="text-xs text-neutral-500">
                              On-chain Soroban SpendGuard kill-switch
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={confirmVoiceIntent}
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0a0f1e] py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
                        >
                          {busy ? "Signing on Stellar…" : "Confirm Kill-Switch Action"}
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    ) : parsedIntent.kind === "schedule_payment" ? (
                      <div className="space-y-4 py-4">
                        <div>
                          <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-[#0f172a]">
                            <CalendarClock className="h-3 w-3 text-[#047857]" /> Agent Scheduled Payment
                          </div>
                          <div className="mt-2 tabular-nums text-3xl font-bold text-[#0f172a]">
                            {formatUsd(parsedIntent.amountUsd)}
                          </div>
                          <div className="text-xs text-slate-500">
                            ≈ ₦{parsedIntent.amountNgn.toLocaleString()} · To{" "}
                            <strong>{parsedIntent.recipientName}</strong>
                          </div>
                          <div className="mt-3 rounded-xl border border-slate-200 bg-[#f7f8fa] p-3 text-xs text-slate-700">
                            <div>
                              <strong>Trigger time:</strong> {parsedIntent.scheduledLabel} ({parsedIntent.cadence})
                            </div>
                            <div className="mt-1 font-medium text-[#047857]">
                              ✓ Agent will ask your permission before sending anything.
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={confirmVoiceIntent}
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#047857] py-3 text-sm font-semibold text-white transition hover:bg-[#065f46] disabled:opacity-50"
                        >
                          <CalendarClock className="h-4 w-4" />
                          {busy ? "Scheduling…" : "Confirm Agent Schedule"}
                        </button>
                      </div>
                    ) : parsedIntent.kind === "bank_transfer" ? (
                      <div className="space-y-4 py-4">
                        <div>
                          <div className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <Building2 className="h-3 w-3" /> Confirm Bank Account Details
                          </div>
                          <div className="mt-2 tabular-nums text-3xl font-bold text-[#0a0f1e]">
                            ₦{parsedIntent.amountNgn.toLocaleString()}
                          </div>
                          <div className="mt-2 rounded-xl border border-[#e2e8f0] bg-[#f4f6fb] p-3 text-xs space-y-1">
                            {parsedIntent.accountName && (
                              <div className="flex items-center justify-between">
                                <span className="text-neutral-500">Account Name</span>
                                <span className="font-bold text-[#0a0f1e]">
                                  {parsedIntent.accountName}
                                </span>
                              </div>
                            )}
                            <div className="flex items-center justify-between">
                              <span className="text-neutral-500">Bank</span>
                              <span className="font-semibold text-[#0a0f1e]">
                                {parsedIntent.bankName}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-neutral-500">Account Number</span>
                              <span className="font-mono font-semibold text-[#0a0f1e]">
                                {parsedIntent.accountNumber}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-neutral-500">Stellar Equivalent</span>
                              <span className="tabular-nums text-neutral-600">
                                ≈ {formatUsd(parsedIntent.amountUsd)}
                              </span>
                            </div>
                          </div>
                          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                            <strong>Testnet Notice:</strong> Settled with free Stellar Testnet XLM.
                            Your bank account is verified live via Paystack, but{" "}
                            <strong>no real Naira</strong> is sent to the bank until Mainnet is
                            enabled.
                          </div>
                        </div>
                        <button
                          onClick={confirmVoiceIntent}
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#047857] py-3 text-sm font-semibold text-white transition hover:bg-[#065f46] disabled:opacity-50"
                        >
                          <Zap className="h-4 w-4" />
                          {busy ? "Settling on Stellar…" : "Confirm & Complete Transfer"}
                        </button>
                      </div>
                    ) : parsedIntent.kind === "wallet_transfer" ? (
                      <div className="space-y-4 py-4">
                        <div>
                          <div className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
                            <Wallet className="h-3 w-3" /> Stellar Wallet Transfer
                          </div>
                          <div className="mt-2 tabular-nums text-3xl font-bold text-[#0a0f1e]">
                            {formatUsd(parsedIntent.amountUsd)}
                          </div>
                          <div className="mt-1 break-all font-mono text-[11px] text-neutral-500">
                            To: {parsedIntent.walletAddress}
                          </div>
                        </div>
                        <button
                          onClick={confirmVoiceIntent}
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Zap className="h-4 w-4" />
                          {busy ? "Settling on Stellar…" : "Confirm & Send to Wallet"}
                        </button>
                      </div>
                    ) : parsedIntent.kind === "split_payment" ? (
                      <div className="space-y-4 py-4">
                        <div>
                          <div className="tabular-nums text-3xl font-bold text-[#0a0f1e]">
                            {formatUsd(parsedIntent.amountUsd)}
                          </div>
                          <div className="tabular-nums text-xs text-neutral-500">
                            ≈ {formatNgn(parsedIntent.amountUsd)} · 1 USD = ₦{NGN_PER_USD.toLocaleString()} · Fee &lt;$0.0001
                          </div>
                        </div>

                        <div className="space-y-2 rounded-2xl bg-[#f4f6fb] p-3.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                            Atomic Stellar Split
                          </div>
                          {parsedIntent.splits.map((s) => (
                            <div
                              key={s.recipientId}
                              className="flex items-center justify-between text-xs"
                            >
                              <span className="font-medium text-[#0a0f1e]">
                                {s.recipientName}{" "}
                                <span className="text-neutral-500">({s.bps / 100}%)</span>
                              </span>
                              <span className="tabular-nums font-semibold text-emerald-700">
                                {formatUsd((parsedIntent.amountUsd * s.bps) / 10_000)}
                              </span>
                            </div>
                          ))}
                        </div>

                        <button
                          onClick={confirmVoiceIntent}
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Zap className="h-4 w-4" />
                          {busy ? "Settling on Stellar…" : "Confirm & Settle in 5s"}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4 py-4">
                        <div>
                          <div className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                            <Lock className="h-3 w-3" /> Soroban Smart Escrow
                          </div>
                          <div className="mt-2 tabular-nums text-3xl font-bold text-[#0a0f1e]">
                            {formatUsd(parsedIntent.amountUsd)}
                          </div>
                          <div className="text-xs text-neutral-500">
                            Locked for <strong>{parsedIntent.recipientName}</strong> · “{parsedIntent.title}”
                          </div>
                        </div>
                        <button
                          onClick={confirmVoiceIntent}
                          disabled={busy}
                          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-50"
                        >
                          <Lock className="h-4 w-4" />
                          {busy ? "Locking in Soroban…" : "Confirm & Lock Escrow"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* 3 Highlight Bento Cards */}
            <section className="grid gap-4 md:grid-cols-3">
              <button
                onClick={() => setTab("escrow")}
                className="group rounded-3xl border border-[#e2e8f0] bg-white p-6 text-left transition hover:border-[#0a0f1e]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-[#0a0f1e]">
                  Conditional Smart Escrow
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                  Stop paying blindly. Lock funds in Soroban until work is delivered, with automatic
                  collaborator/tax splits on release or deadline refunds.
                </p>
              </button>

              <button
                onClick={() => setTab("invoices")}
                className="group rounded-3xl border border-[#e2e8f0] bg-white p-6 text-left transition hover:border-[#0a0f1e]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <FileText className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-[#0a0f1e]">
                  Auto-Split Business Invoices
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                  Send one invoice link—when paid, Stellar splits revenue across your team and tax
                  vault in a single 5-second atomic transaction.
                </p>
              </button>

              <button
                onClick={() => setTab("agents")}
                className="group rounded-3xl border border-[#e2e8f0] bg-white p-6 text-left transition hover:border-[#0a0f1e]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-neutral-100 text-[#0a0f1e]">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-[#0a0f1e]">
                  On-Chain AI SpendGuard
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                  Let AI agents pay suppliers via HTTP 402 MPP strictly inside on-chain daily limits,
                  recipient allowlists, and a voice-controlled kill-switch.
                </p>
              </button>
            </section>
          </div>
        )}

        {/* TAB 2: FINTECH SEND MONEY (NIGERIAN BANKS + ANY STELLAR WALLET) */}
        {tab === "send" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleFintechSend}
              className="space-y-5 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">Send Money</h2>
                  <p className="text-xs text-neutral-500">
                    Pay any Nigerian bank account (NIP) or any Stellar wallet address (`G...`) in 5 seconds.
                  </p>
                </div>

                <div className="inline-flex rounded-full border border-[#e2e8f0] bg-[#eef2f9] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setSendMode("bank")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition ${
                      sendMode === "bank"
                        ? "bg-[#0a0f1e] text-white"
                        : "text-neutral-600"
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5" /> Nigerian Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendMode("wallet")}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold transition ${
                      sendMode === "wallet"
                        ? "bg-[#0a0f1e] text-white"
                        : "text-neutral-600"
                    }`}
                  >
                    <Wallet className="h-3.5 w-3.5" /> Stellar Wallet
                  </button>
                </div>
              </div>

              {sendMode === "bank" ? (
                <div className="space-y-4 text-xs">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="font-semibold text-neutral-700">Select Nigerian Bank</span>
                      <select
                        value={bankCode}
                        onChange={(e) => setBankCode(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2.5 text-sm"
                      >
                        {(state?.banks || []).map((b) => (
                          <option key={b.code} value={b.code}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="font-semibold text-neutral-700">10-Digit NUBAN Account</span>
                      <input
                        value={accountNumber}
                        onChange={(e) =>
                          setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))
                        }
                        placeholder="e.g. 8031234568"
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2.5 font-mono text-sm"
                      />
                    </label>
                  </div>

                  {/* Verified NUBAN Account Name Pill */}
                  <div className="rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] px-4 py-3">
                    {resolvingBank ? (
                      <span className="text-xs text-neutral-500">
                        Verifying NUBAN account name…
                      </span>
                    ) : resolvedBank ? (
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          <span className="text-sm font-bold text-[#0a0f1e]">
                            {resolvedBank.accountName}
                          </span>
                          <span className="text-xs text-neutral-500">
                            · {resolvedBank.bankName}
                          </span>
                        </div>
                        <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-neutral-600">
                          {resolvedBank.mode === "paystack-live"
                            ? "Paystack NUBAN Verified"
                            : "NIP Sandbox Verified"}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-500">
                        {bankResolveError ? (
                          <span className="font-medium text-amber-700">{bankResolveError}</span>
                        ) : (
                          "Enter a 10-digit NUBAN account number to verify the real account holder via Paystack."
                        )}
                      </span>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="font-semibold text-neutral-700">Amount (₦ Naira)</span>
                      <input
                        type="number"
                        min={500}
                        step={500}
                        value={bankAmountNgn}
                        onChange={(e) => setBankAmountNgn(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2.5 text-sm font-bold tabular-nums"
                      />
                      <span className="mt-1 block text-[11px] text-neutral-500 tabular-nums">
                        ≈ {formatUsd(bankAmountNgn / NGN_PER_USD)} · settles on Stellar in 5s
                      </span>
                    </label>

                    <label className="block">
                      <span className="font-semibold text-neutral-700">
                        Auto-Save Split ({sendSavingsPct}% to Savings Vault)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        step={5}
                        value={sendSavingsPct}
                        onChange={(e) => setSendSavingsPct(Number(e.target.value))}
                        className="mt-3 w-full accent-emerald-600"
                      />
                      <span className="mt-1 block text-[11px] text-neutral-500">
                        {sendSavingsPct > 0
                          ? `Automatically routes ${sendSavingsPct}% to your on-chain Savings Vault.`
                          : "100% goes to the bank recipient."}
                      </span>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  <label className="block">
                    <span className="font-semibold text-neutral-700">
                      Recipient Stellar Wallet Address (`G...`)
                    </span>
                    <input
                      value={walletDest}
                      onChange={(e) => setWalletDest(e.target.value)}
                      placeholder="G..."
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2.5 font-mono text-xs"
                    />
                  </label>

                  {/* Quick-fill funded Testnet contacts */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-neutral-500">Quick-fill Testnet wallet:</span>
                    {(state?.contacts || []).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setWalletDest(c.address)}
                        className="rounded-full border border-[#cbd5e1] bg-[#f4f6fb] px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:border-[#0a0f1e]"
                      >
                        {c.name} ({c.address.slice(0, 5)}…)
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="font-semibold text-neutral-700">Amount (USD)</span>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={walletAmountUsd}
                        onChange={(e) => setWalletAmountUsd(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2.5 text-sm font-bold tabular-nums"
                      />
                      <span className="mt-1 block text-[11px] text-neutral-500 tabular-nums">
                        ≈ {formatNgn(walletAmountUsd)} · {(walletAmountUsd / 0.25).toFixed(2)} XLM
                      </span>
                    </label>

                    <label className="block">
                      <span className="font-semibold text-neutral-700">
                        Auto-Save Split ({sendSavingsPct}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        step={5}
                        value={sendSavingsPct}
                        onChange={(e) => setSendSavingsPct(Number(e.target.value))}
                        className="mt-3 w-full accent-emerald-600"
                      />
                    </label>
                  </div>
                </div>
              )}

              <label className="block text-xs">
                <span className="font-semibold text-neutral-700">Narration / Note</span>
                <input
                  value={sendNarration}
                  onChange={(e) => setSendNarration(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                />
              </label>

              {sendMode === "bank" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                  <strong>Testnet Disclaimer:</strong> Stellar settlement runs on free{" "}
                  <strong>Testnet XLM</strong>. Paystack verifies the real Nigerian bank account and
                  recipient live, but <strong>no real Naira is credited</strong> to the recipient’s
                  bank until Mainnet tokens &amp; Registered Business payouts are enabled.
                </div>
              )}

              <button
                type="submit"
                disabled={
                  busy ||
                  (sendMode === "bank" && !resolvedBank) ||
                  (sendMode === "wallet" && !walletDest.trim())
                }
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                {busy
                  ? "Settling on Stellar Testnet…"
                  : sendMode === "bank"
                    ? `Send ₦${bankAmountNgn.toLocaleString()} to ${resolvedBank?.bankName || "Bank"}`
                    : `Send ${formatUsd(walletAmountUsd)} to Stellar Wallet`}
              </button>
            </form>

            {/* Right: Live Wallet & Off-Ramp Status Card */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-3xl border border-[#e2e8f0] bg-[#0a0f1e] p-6 text-white">
                <div className="text-xs font-medium text-neutral-400">
                  Connected Stellar Testnet Account
                </div>
                <div className="mt-2 tabular-nums text-3xl font-bold">
                  {state?.walletBalanceXlm !== null && state?.walletBalanceXlm !== undefined
                    ? `${state.walletBalanceXlm.toLocaleString(undefined, { maximumFractionDigits: 2 })} XLM`
                    : "Preview Balance"}
                </div>
                {state?.walletBalanceXlm !== null && state?.walletBalanceXlm !== undefined && (
                  <div className="mt-1 tabular-nums text-xs text-emerald-400">
                    ≈ {formatUsd(state.walletBalanceXlm * (state.rates?.usdPerXlm || 0.25))} ·{" "}
                    ₦{Math.round(state.walletBalanceXlm * (state.rates?.usdPerXlm || 0.25) * (state.rates?.ngnPerUsd || 1550)).toLocaleString()}
                  </div>
                )}
                <div className="mt-4 rounded-xl bg-white/10 p-3 font-mono text-[11px] break-all text-neutral-300">
                  {state?.walletAddress}
                </div>
              </div>

              <div className="rounded-3xl border border-[#e2e8f0] bg-white p-5 text-xs text-neutral-600">
                <div className="font-bold text-[#0a0f1e]">
                  How Nigerian Bank Payouts Work
                </div>
                <ol className="mt-2 list-decimal space-y-1.5 pl-4 leading-relaxed">
                  <li>
                    <strong>On-Chain Settlement (Live):</strong> Your transfer settles in 5 seconds
                    through <code>rabaz-core</code> on Stellar Testnet (with any auto-savings split).
                  </li>
                  <li>
                    <strong>Bank Payout (NIP):</strong>{" "}
                    {state?.paystackLive
                      ? "Connected to live Paystack NUBAN & Transfer API."
                      : "Running in transparent NIP Sandbox mode (add PAYSTACK_SECRET_KEY in app/.env.local for live Paystack bank transfers)."}
                  </li>
                </ol>
              </div>
            </div>
          </div>
        )}

        {/* TAB: RECEIVE MONEY (STELLAR WALLET + VIRTUAL NGN ACCOUNT + REQUEST LINK) */}
        {tab === "receive" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-6">
              {/* Stellar Wallet Receive Card */}
              <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold">Receive on Stellar</h2>
                    <p className="text-xs text-neutral-500">
                      Share your Stellar address to receive XLM, USDC, or EURC in 5 seconds.
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Testnet Live
                  </span>
                </div>

                <div className="mt-4 rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                    Your Stellar Public Address (`G...`)
                  </div>
                  <div className="mt-1.5 break-all font-mono text-xs text-[#0a0f1e]">
                    {receiveData?.address || state?.walletAddress}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() =>
                        copyValue("addr", receiveData?.address || state?.walletAddress || "")
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0a0f1e] px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
                    >
                      {copiedKey === "addr" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied!
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> Copy Address
                        </>
                      )}
                    </button>
                    <button
                      onClick={loadState}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#cbd5e1] bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:border-[#0a0f1e]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Refresh Balance
                    </button>
                  </div>
                </div>
              </div>

              {/* Real Testnet Faucet / Wallet Info Card */}
              <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6">
                <h2 className="text-lg font-bold">Need Testnet XLM?</h2>
                <p className="mt-1 text-xs leading-relaxed text-neutral-500">
                  Every new email sign-up automatically generates a unique Stellar Testnet wallet
                  funded by Stellar Friendbot. You can also receive Testnet XLM from any external
                  Stellar wallet (Varial, Freighter, Lobstr, or Stellar Lab) to the address above.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={handleFriendbotTopUp}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065f46] disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" /> Fund via Stellar Friendbot
                  </button>
                  <a
                    href={`https://stellar.expert/explorer/testnet/account/${receiveData?.address || state?.walletAddress || ""}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-4 py-2 text-xs font-semibold text-[#0a0f1e] hover:border-[#0a0f1e]"
                  >
                    Inspect Account <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </div>

            {/* Right: Shareable Payment Request Link + Live Incoming Activity */}
            <div className="space-y-5 lg:col-span-6">
              <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6">
                <h2 className="text-lg font-bold">Request a Payment</h2>
                <p className="text-xs text-neutral-500">
                  Generate a real shareable link—anyone who opens it lands on Send Money pre-filled
                  with your Stellar wallet address and amount.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <label className="block">
                    <span className="font-semibold text-neutral-700">Amount (USD)</span>
                    <input
                      type="number"
                      min={1}
                      value={reqAmountUsd}
                      onChange={(e) => setReqAmountUsd(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                    />
                    <span className="mt-1 block text-[11px] text-neutral-500">
                      ≈ {formatNgn(reqAmountUsd)}
                    </span>
                  </label>
                  <label className="block">
                    <span className="font-semibold text-neutral-700">Note</span>
                    <input
                      value={reqMemo}
                      onChange={(e) => setReqMemo(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                    />
                  </label>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={() =>
                      copyValue(
                        "link",
                        `${typeof window !== "undefined" ? window.location.origin : "https://rabaz.xyz"}/app?payTo=${receiveData?.address || ""}&amount=${reqAmountUsd}&memo=${encodeURIComponent(reqMemo)}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#047857] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#065f46]"
                  >
                    {copiedKey === "link" ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Payment Link Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Payment Request Link
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Live On-Chain Incoming Feed from Stellar Horizon Testnet */}
              <div className="rounded-3xl border border-[#e2e8f0] bg-white p-6">
                <h2 className="text-base font-bold">Recent On-Chain Deposits (Horizon Testnet)</h2>
                {!receiveData?.incoming.length ? (
                  <p className="mt-2 text-xs text-neutral-500">
                    No recent incoming Horizon payments yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {receiveData.incoming.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono font-semibold text-[#0a0f1e]">
                            From {tx.from.slice(0, 8)}…{tx.from.slice(-4)}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="tabular-nums font-bold text-emerald-700">
                            +{Number(tx.amountXlm).toLocaleString(undefined, { maximumFractionDigits: 2 })}{" "}
                            {tx.asset}
                          </span>
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: SCHEDULED & RECURRING PAYMENTS */}
        {tab === "schedules" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleCreateSchedule}
              className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Schedule a Payment</h2>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Right on time
                </span>
              </div>
              <p className="text-xs text-neutral-500">
                Approve a recurring transfer to any Nigerian bank or Stellar wallet. Pause or run
                anytime—protected by your rabaz account.
              </p>

              {!user && (
                <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  <span>Sign in to save & execute your personal schedules.</span>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="rounded-lg bg-[#0a0f1e] px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Sign in
                  </button>
                </div>
              )}

              <div className="inline-flex w-full rounded-xl border border-[#e2e8f0] bg-[#eef2f9] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setSchedType("bank")}
                  className={`flex-1 rounded-lg py-1.5 font-semibold ${
                    schedType === "bank" ? "bg-[#0a0f1e] text-white" : "text-neutral-600"
                  }`}
                >
                  Nigerian Bank
                </button>
                <button
                  type="button"
                  onClick={() => setSchedType("wallet")}
                  className={`flex-1 rounded-lg py-1.5 font-semibold ${
                    schedType === "wallet" ? "bg-[#0a0f1e] text-white" : "text-neutral-600"
                  }`}
                >
                  Stellar Wallet
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <label className="block">
                  <span className="font-semibold text-neutral-700">Schedule Label</span>
                  <input
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                  />
                </label>

                {schedType === "bank" ? (
                  <>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="block">
                        <span className="font-semibold text-neutral-700">Bank</span>
                        <select
                          value={schedBankCode}
                          onChange={(e) => setSchedBankCode(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-2.5 py-2 text-sm"
                        >
                          {(state?.banks || []).map((b) => (
                            <option key={b.code} value={b.code}>
                              {b.shortName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block">
                        <span className="font-semibold text-neutral-700">10-Digit NUBAN</span>
                        <input
                          value={schedAccount}
                          onChange={(e) =>
                            setSchedAccount(e.target.value.replace(/\D/g, "").slice(0, 10))
                          }
                          className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-2.5 py-2 font-mono text-sm"
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="font-semibold text-neutral-700">Amount (₦ Naira)</span>
                      <input
                        type="number"
                        min={500}
                        step={500}
                        value={schedAmountNgn}
                        onChange={(e) => setSchedAmountNgn(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="block">
                      <span className="font-semibold text-neutral-700">Stellar Address (`G...`)</span>
                      <input
                        value={schedWallet}
                        onChange={(e) => setSchedWallet(e.target.value)}
                        placeholder="G..."
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-neutral-700">Amount (USD)</span>
                      <input
                        type="number"
                        min={1}
                        value={schedAmountUsd}
                        onChange={(e) => setSchedAmountUsd(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                      />
                    </label>
                  </>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-semibold text-neutral-700">Exact Date &amp; Time</span>
                    <input
                      type="datetime-local"
                      value={schedDateTime}
                      onChange={(e) => setSchedDateTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-2.5 py-2 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-neutral-700">Repeat</span>
                    <select
                      value={schedCadence}
                      onChange={(e) =>
                        setSchedCadence(
                          e.target.value as "once" | "daily" | "weekly" | "monthly"
                        )
                      }
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-2.5 py-2 text-xs"
                    >
                      <option value="once">One-time (Exact time)</option>
                      <option value="daily">Every Day</option>
                      <option value="weekly">Every Week</option>
                      <option value="monthly">Every Month</option>
                    </select>
                  </label>
                </div>

                <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-[#f4f6fb] px-3 py-2.5 text-xs font-medium text-[#0a0f1e]">
                  <input
                    type="checkbox"
                    checked={schedRequireApproval}
                    onChange={(e) => setSchedRequireApproval(e.target.checked)}
                    className="h-4 w-4 accent-[#047857]"
                  />
                  Ask my permission when the scheduled time arrives
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0a0f1e] py-3 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  <CalendarClock className="h-4 w-4" />
                  Save Schedule
                </button>
                <button
                  type="button"
                  onClick={(e) => handleCreateSchedule(e, 15)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#047857] px-4 py-3 text-xs font-semibold text-white hover:bg-[#065f46] disabled:opacity-50"
                >
                  <Zap className="h-3.5 w-3.5" /> Test in 15s
                </button>
              </div>
            </form>

            <div className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Your Scheduled Payments</h2>
                <span className="rounded-full bg-[#eef2f9] px-3 py-1 text-xs font-semibold text-neutral-600">
                  {schedules.length} active
                </span>
              </div>

              {schedules.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#cbd5e1] p-8 text-center text-xs text-neutral-500">
                  No scheduled payments yet. Create a recurring Nigerian bank or Stellar wallet
                  transfer on the left.
                </div>
              ) : (
                <div className="space-y-3">
                  {schedules.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#0a0f1e]">{s.title}</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              s.status === "awaiting_approval"
                                ? "bg-amber-100 text-amber-800"
                                : s.status === "completed"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : s.status === "declined"
                                    ? "bg-rose-100 text-rose-700"
                                    : s.active
                                      ? "bg-slate-200 text-slate-800"
                                      : "bg-neutral-200 text-neutral-600"
                            }`}
                          >
                            {s.status === "awaiting_approval"
                              ? "Awaiting Permission"
                              : s.status === "scheduled"
                                ? `${s.cadence} · ${formatCountdown(s.nextRunAt)}`
                                : s.status}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-neutral-500">
                          {s.destinationType === "bank"
                            ? `${s.bankName} · ${s.accountNumber} (${s.accountName})`
                            : `Wallet ${s.walletAddress?.slice(0, 6)}…${s.walletAddress?.slice(-6)}`}{" "}
                          · {s.requireApproval ? "Asks permission first" : "Auto"} · Ran {s.runCount}×
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="mr-2 text-right">
                          <div className="tabular-nums text-sm font-bold">
                            ₦{s.amountNgn.toLocaleString()}
                          </div>
                          <div className="tabular-nums text-[11px] text-neutral-500">
                            {formatUsd(s.amountUsd)}
                          </div>
                        </div>

                        {s.status === "awaiting_approval" ? (
                          <>
                            <button
                              onClick={() => handleScheduleAction(s.id, "approve")}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065f46]"
                            >
                              Approve &amp; Pay
                            </button>
                            <button
                              onClick={() => handleScheduleAction(s.id, "decline")}
                              disabled={busy}
                              className="rounded-xl border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700"
                            >
                              Decline
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => handleScheduleAction(s.id, "trigger_now")}
                              disabled={busy || !s.active}
                              title="Simulate scheduled time reached so the agent asks for permission now"
                              className="inline-flex items-center gap-1 rounded-xl bg-[#047857] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#065f46] disabled:opacity-40"
                            >
                              <Play className="h-3 w-3" /> Ask Permission Now
                            </button>
                            <button
                              onClick={() => handleScheduleAction(s.id, "toggle")}
                              disabled={busy}
                              className="rounded-xl border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:border-[#0a0f1e]"
                            >
                              {s.active ? "Pause" : "Resume"}
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleDeleteSchedule(s.id)}
                          disabled={busy}
                          className="rounded-xl p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete schedule"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: SPLIT & ESCROW */}
        {tab === "escrow" && (
          <div className="space-y-5">
            <div className="inline-flex rounded-2xl border border-[#e2e8f0] bg-white p-1">
              <button
                type="button"
                onClick={() => setEscrowSubTab("milestones")}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  escrowSubTab === "milestones"
                    ? "bg-emerald-700 text-white"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                Milestone Contracts ({state?.milestoneContracts?.length || 0})
              </button>
              <button
                type="button"
                onClick={() => setEscrowSubTab("single")}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  escrowSubTab === "single"
                    ? "bg-emerald-700 text-white"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                Single Escrow ({state?.escrows.length || 0})
              </button>
            </div>

            {escrowSubTab === "milestones" ? (
              <MilestoneContractsPanel
                contacts={state?.contacts || []}
                contracts={state?.milestoneContracts || []}
                ngnPerUsd={state?.rates.ngnPerUsd || NGN_PER_USD}
                onUpdated={async (b) => {
                  setBanner({
                    type: b.type === "ok" ? "success" : "error",
                    text: b.text,
                    explorerUrl: b.url,
                  });
                  await loadState();
                }}
              />
            ) : (
              <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleCreateEscrow}
              className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-5"
            >
              <h2 className="text-lg font-bold">Lock a Smart Escrow</h2>
              <p className="text-xs text-neutral-500">
                Tokens lock inside our Protocol 30 Soroban contract until you click Approve & Release.
              </p>

              <div className="space-y-3 text-xs">
                <label className="block">
                  <span className="font-medium text-neutral-700">Deliverable / Milestone</span>
                  <input
                    value={escrowTitle}
                    onChange={(e) => setEscrowTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-medium text-neutral-700">Recipient</span>
                    <select
                      value={escrowRecipient}
                      onChange={(e) => setEscrowRecipient(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                    >
                      {state?.contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-medium text-neutral-700">Amount (USD)</span>
                    <input
                      type="number"
                      min={1}
                      value={escrowAmount}
                      onChange={(e) => setEscrowAmount(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-medium text-neutral-700">Auto-Split On Release</span>
                    <select
                      value={escrowSplitRecipient}
                      onChange={(e) => setEscrowSplitRecipient(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                    >
                      {state?.contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-medium text-neutral-700">Split %</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={escrowSplitPct}
                      onChange={(e) => setEscrowSplitPct(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0a0f1e] py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {busy ? "Locking…" : `Lock ${formatUsd(escrowAmount)} in Soroban Escrow`}
              </button>
            </form>

            <div className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-7">
              <h2 className="text-lg font-bold">Active & Settled Escrow Vaults</h2>
              {!state?.escrows.length ? (
                <div className="rounded-2xl border border-dashed border-[#cbd5e1] p-8 text-center text-xs text-neutral-500">
                  No escrows yet. Lock one on the left (or via Voice Pay) and test 1-click atomic release!
                </div>
              ) : (
                <div className="space-y-3">
                  {state.escrows.map((e) => (
                    <div
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold">{e.title}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              e.status === "open"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {e.status}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-neutral-600">
                          To <strong>{e.recipientName}</strong>
                          {e.splitBps > 0 && e.splitRecipientName
                            ? ` (${(10_000 - e.splitBps) / 100}%) + ${e.splitRecipientName} (${e.splitBps / 100}%)`
                            : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="tabular-nums text-base font-bold">
                            {formatUsd(e.amountUsd)}
                          </div>
                          <div className="tabular-nums text-[11px] text-neutral-500">
                            {formatNgn(e.amountUsd)}
                          </div>
                        </div>

                        {e.status === "open" ? (
                          <button
                            onClick={() => handleReleaseEscrow(e.id)}
                            disabled={busy}
                            className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Approve & Release
                          </button>
                        ) : e.releaseExplorerUrl ? (
                          <a
                            href={e.releaseExplorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            Proof <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
            )}
          </div>
        )}

        {/* TAB 3: BUSINESS INVOICES */}
        {tab === "invoices" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleCreateInvoice}
              className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-5"
            >
              <h2 className="text-lg font-bold">Create Auto-Split Invoice</h2>
              <div className="space-y-3 text-xs">
                <label className="block">
                  <span className="font-medium text-neutral-700">Invoice Item</span>
                  <input
                    value={invTitle}
                    onChange={(e) => setInvTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
                  />
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-medium text-neutral-700">Amount (USD)</span>
                    <input
                      type="number"
                      min={1}
                      value={invAmount}
                      onChange={(e) => setInvAmount(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-neutral-700">Auto-Save Split %</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      value={invSplitPct}
                      onChange={(e) => setInvSplitPct(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 pt-1 text-xs font-medium text-neutral-700">
                  <input
                    type="checkbox"
                    checked={invEscrow}
                    onChange={(e) => setInvEscrow(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  Protect payment with Soroban Smart Escrow
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-2xl bg-[#0a0f1e] py-3 text-sm font-semibold text-white hover:bg-neutral-800"
              >
                Create Checkout Invoice
              </button>
            </form>

            <div className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-7">
              <h2 className="text-lg font-bold">Live Checkout Invoices</h2>
              <div className="space-y-3">
                {state?.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-neutral-500">
                          {inv.id}
                        </span>
                        <span className="text-sm font-bold">{inv.title}</span>
                        {inv.escrowProtected && (
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                            Escrow
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-neutral-500">
                        {inv.merchantName} · Auto-split {inv.splitBps / 100}% to Savings/Collaborator
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="tabular-nums text-base font-bold">
                          {formatUsd(inv.amountUsd)}
                        </div>
                        <div className="tabular-nums text-[11px] text-neutral-500">
                          {formatNgn(inv.amountUsd)}
                        </div>
                      </div>
                      {inv.status === "unpaid" ? (
                        <button
                          onClick={() => handlePayInvoice(inv)}
                          disabled={busy}
                          className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {inv.escrowProtected ? "Fund Escrow" : "Pay & Split"}
                        </button>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold capitalize text-emerald-800">
                          {inv.status}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: AI AGENTS (HTTP 402 MPP + ON-CHAIN SPENDGUARD) */}
        {tab === "agents" && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">On-Chain SpendGuard</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    state?.agentPolicy.frozen
                      ? "bg-rose-100 text-rose-700"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {state?.agentPolicy.frozen ? "FROZEN" : "ACTIVE"}
                </span>
              </div>

              <div className="rounded-2xl bg-[#f4f6fb] p-4">
                <div className="flex justify-between text-xs text-neutral-600">
                  <span>Rolling 24h Agent Spend</span>
                  <span className="tabular-nums font-semibold text-[#0a0f1e]">
                    {formatUsd(state?.agentPolicy.spentTodayUsd ?? 0)} /{" "}
                    {formatUsd(state?.agentPolicy.dailyLimitUsd ?? 5)}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-200">
                  <div
                    className={`h-full transition-all ${
                      state?.agentPolicy.frozen ? "bg-rose-500" : "bg-emerald-600"
                    }`}
                    style={{ width: `${Math.max(agentSpentPct, 3)}%` }}
                  />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white p-2.5">
                    <div className="text-neutral-500">Per-Tx Cap</div>
                    <div className="tabular-nums font-bold">
                      {formatUsd(state?.agentPolicy.maxPerTxUsd ?? 1.25)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-2.5">
                    <div className="text-neutral-500">Allowlist</div>
                    <div className="font-bold">3 Verified</div>
                  </div>
                </div>
              </div>

              <button
                onClick={toggleAgentFreeze}
                disabled={busy}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold text-white transition ${
                  state?.agentPolicy.frozen
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {state?.agentPolicy.frozen ? (
                  <>
                    <Unlock className="h-4 w-4" /> Unfreeze AI Agent
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" /> Activate Emergency Kill-Switch
                  </>
                )}
              </button>
            </div>

            <div className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6 lg:col-span-7">
              <h2 className="text-lg font-bold">
                Live Agent Payment Rail (`POST /api/agent/pay`)
              </h2>
              <p className="text-xs text-neutral-600">
                Test how our Soroban SpendGuard + HTTP 402 MPP voucher layer handles valid,
                over-budget, and unapproved agent payout requests in real time.
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() =>
                    runAgentPay({
                      amountUsd: 0.5,
                      recipientId: "tunde",
                      purpose: "AI Agent paid supplier invoice #42",
                    })
                  }
                  disabled={busy}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Run Valid Agent Payout ($0.50)
                </button>
                <button
                  onClick={() =>
                    runAgentPay({
                      amountUsd: 3.0,
                      recipientId: "tunde",
                      purpose: "Over per-tx cap test",
                    })
                  }
                  disabled={busy}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Test Over-Limit ($3.00 → 402)
                </button>
                <button
                  onClick={() =>
                    runAgentPay({
                      amountUsd: 0.25,
                      recipientId: "rogue",
                      purpose: "Unapproved vendor test",
                      simulateUnapproved: true,
                    })
                  }
                  disabled={busy}
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Test Unapproved Vendor (→ 402)
                </button>
              </div>

              <pre className="max-h-72 overflow-auto rounded-2xl bg-[#0a0f1e] p-4 font-mono text-xs leading-relaxed text-emerald-300">
                {agentResponse ||
                  `POST /api/agent/pay\nContent-Type: application/json\n\n{\n  "recipientId": "tunde",\n  "amountUsd": 0.50,\n  "purpose": "Supplier invoice #42"\n}\n\n// Click a button above to execute live against Soroban SpendGuard.`}
              </pre>
            </div>
          </div>
        )}

        {/* TAB 5: PUBLIC PROOF OF PAYMENT RECEIPTS */}
        {tab === "receipts" && (
          <div className="space-y-4 rounded-3xl border border-[#e2e8f0] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold">Don’t take our word. Follow the receipt.</h2>
                <p className="text-xs text-neutral-500">
                  Every voice transfer, atomic split, escrow settlement, and AI agent payout is
                  anchored on Stellar Protocol 30.
                </p>
              </div>
              <span className="rounded-full bg-[#eef2f9] px-3 py-1 font-mono text-xs text-neutral-700">
                {state?.receipts.length ?? 0} verified records
              </span>
            </div>

            {!state?.receipts.length ? (
              <div className="rounded-2xl border border-dashed border-[#cbd5e1] p-10 text-center text-sm text-neutral-500">
                No receipts yet — try a Voice Pay command or AI Agent payout to generate your first
                verifiable Stellar receipt!
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {state.receipts.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="font-mono text-[11px] font-bold text-neutral-500">
                          {r.id} · {r.kind.replace("_", " ").toUpperCase()}
                        </span>
                        <div className="mt-0.5 text-sm font-bold text-[#0a0f1e]">
                          {r.title}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular-nums text-base font-bold text-emerald-700">
                          {formatUsd(r.amountUsd)}
                        </div>
                        <div className="tabular-nums text-[11px] text-neutral-500">
                          {formatNgn(r.amountUsd)}
                        </div>
                      </div>
                    </div>

                    {r.splits && r.splits.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {r.splits.map((s, idx) => (
                          <span
                            key={idx}
                            className="rounded-full border border-[#cbd5e1] bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-700"
                          >
                            {s.name}: {s.pct}% ({formatUsd(s.amountUsd)})
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e8f0] pt-2.5 text-[11px] text-neutral-500">
                      <span>
                        Settled in {(r.settlementMs / 1000).toFixed(2)}s ·{" "}
                        {r.onChain ? "Stellar Testnet" : "Local Preview"}
                      </span>
                      {r.explorerUrl ? (
                        <a
                          href={r.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                        >
                          Stellar Expert <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : r.mppVoucherSig ? (
                        <span className="font-mono text-[10px]">
                          MPP sig: {r.mppVoucherSig.slice(0, 12)}…
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* SIGN UP / SIGN IN MODAL (EMAIL-ONLY, 1-STEP) */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-[#e2e8f0] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xl font-bold tracking-tight text-[#0a0f1e]">
                  rabaz<span className="text-emerald-600">.</span>
                </span>
                <p className="mt-0.5 text-xs text-neutral-500">
                  Enter your email to sign up or sign in—no passwords needed.
                </p>
              </div>
              <button
                onClick={() => setAuthModalOpen(false)}
                className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-[#0a0f1e]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {authError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3 text-xs">
              <label className="block">
                <span className="font-semibold text-neutral-700">Email Address</span>
                <input
                  required
                  autoFocus
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1.5 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3.5 py-3 text-sm focus:border-[#0a0f1e] focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-2xl bg-[#0a0f1e] py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-50"
              >
                {busy ? "Signing in…" : "Continue with Email"}
              </button>
            </form>

            <div className="mt-4 border-t border-[#e2e8f0] pt-3">
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={busy}
                className="w-full rounded-2xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                1-Click Demo Account (demo@rabaz.xyz)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MOBILE "MORE" DRAWER SHEET */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-xs md:hidden"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t border-[#e2e8f0] bg-white p-5 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-neutral-300" />
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-bold text-[#0a0f1e]">More Tools</span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    key: "schedules" as TabKey,
                    label: "Schedules",
                    desc: "Timed agent payouts",
                    icon: <CalendarClock className="h-4 w-4" />,
                    badge: awaitingSchedules.length || undefined,
                  },
                  {
                    key: "invoices" as TabKey,
                    label: "Invoices",
                    desc: "Payable links",
                    icon: <FileText className="h-4 w-4" />,
                  },
                  {
                    key: "agents" as TabKey,
                    label: "AI Agents",
                    desc: "SpendGuard caps",
                    icon: <Bot className="h-4 w-4" />,
                  },
                  {
                    key: "receipts" as TabKey,
                    label: "Receipts",
                    desc: "On-chain ledger",
                    icon: <Receipt className="h-4 w-4" />,
                    badge: state?.receipts.length || undefined,
                  },
                ]
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setTab(item.key);
                    setMobileMoreOpen(false);
                  }}
                  className={`flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition ${
                    tab === item.key
                      ? "border-[#047857] bg-emerald-50 text-[#0a0f1e]"
                      : "border-[#e2e8f0] bg-[#f4f6fb] text-[#0a0f1e]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="text-[#047857]">{item.icon}</span>
                    {item.badge ? (
                      <span className="rounded-full bg-[#047857] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {item.badge}
                      </span>
                    ) : null}
                  </div>
                  <span className="mt-1 text-xs font-bold">{item.label}</span>
                  <span className="text-[11px] text-neutral-500">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MOBILE FIXED BOTTOM NAVIGATION BAR */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#e2e8f0] bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5">
          {(
            [
              { key: "voice" as TabKey, label: "Pay", icon: <Mic className="h-4 w-4" /> },
              { key: "send" as TabKey, label: "Send", icon: <Send className="h-4 w-4" /> },
              { key: "receive" as TabKey, label: "Receive", icon: <ArrowDownLeft className="h-4 w-4" /> },
              { key: "escrow" as TabKey, label: "Escrow", icon: <Split className="h-4 w-4" /> },
            ]
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                tab === item.key
                  ? "text-[#047857]"
                  : "text-neutral-500 hover:text-[#0a0f1e]"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setMobileMoreOpen((v) => !v)}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
              ["schedules", "invoices", "agents", "receipts"].includes(tab) || mobileMoreOpen
                ? "text-[#047857]"
                : "text-neutral-500 hover:text-[#0a0f1e]"
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
            <span>More</span>
            {awaitingSchedules.length > 0 && (
              <span className="absolute right-3 top-1 h-2 w-2 rounded-full bg-amber-500" />
            )}
          </button>
        </div>
      </nav>
    </div>
  );
}
