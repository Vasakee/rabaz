"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Unlock,
  XCircle,
} from "lucide-react";
import type {
  AgentApprovalRecord,
  AgentPolicyRecord,
  AutonomousLogRecord,
  AutonomousRuleRecord,
  Contact,
} from "@/lib/types";
import { friendlyError } from "@/lib/errors";
import { AutonomousAgentSection } from "./AutonomousAgentSection";

interface Props {
  policy: AgentPolicyRecord;
  contacts: Contact[];
  approvals: AgentApprovalRecord[];
  rules: AutonomousRuleRecord[];
  logs: AutonomousLogRecord[];
  rates: {
    ngnPerUsd: number;
    kesPerUsd?: number;
    ghsPerUsd?: number;
    zarPerUsd?: number;
    usdPerXlm: number;
  };
  liquidUsd: number;
  onToggleFreeze: () => Promise<void>;
  onUpdated: (banner: {
    type: "success" | "error";
    text: string;
    explorerUrl?: string;
  }) => Promise<void> | void;
}

interface TraceStep {
  step: number;
  title: string;
  status: "ok" | "warn" | "err" | "running";
  detail: string;
  explorerUrl?: string;
}

const X402_SERVICES = [
  {
    id: "fx-oracle",
    label: "FX & Liquidity Feed",
    price: "$0.25",
    badge: "Allowlisted · Auto-Pay",
    tone: "emerald",
  },
  {
    id: "risk-report",
    label: "Wallet Risk Audit",
    price: "$0.50",
    badge: "Allowlisted · Auto-Pay",
    tone: "emerald",
  },
  {
    id: "bulk-dataset",
    label: "Corridor Dataset",
    price: "$3.00",
    badge: "Over Cap · Approval",
    tone: "amber",
  },
  {
    id: "unverified-api",
    label: "Unknown Broker",
    price: "$0.25",
    badge: "Unverified · Approval",
    tone: "rose",
  },
] as const;

export function AgenticPaymentsPanel({
  policy,
  contacts,
  approvals,
  rules,
  logs,
  rates,
  liquidUsd,
  onToggleFreeze,
  onUpdated,
}: Props) {
  const [editingPolicy, setEditingPolicy] = useState(false);
  const [maxPerTxUsd, setMaxPerTxUsd] = useState(policy.maxPerTxUsd);
  const [dailyLimitUsd, setDailyLimitUsd] = useState(policy.dailyLimitUsd);
  const [allowedAddrs, setAllowedAddrs] = useState<string[]>(
    policy.allowedRecipients
  );
  const [selectedService, setSelectedService] = useState<string>("fx-oracle");
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [unlockedJson, setUnlockedJson] = useState<string>("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  useEffect(() => {
    setMaxPerTxUsd(policy.maxPerTxUsd);
    setDailyLimitUsd(policy.dailyLimitUsd);
    setAllowedAddrs(policy.allowedRecipients);
  }, [policy.maxPerTxUsd, policy.dailyLimitUsd, policy.allowedRecipients]);

  const spentPct = Math.min(
    100,
    Math.round((policy.spentTodayUsd / Math.max(0.01, policy.dailyLimitUsd)) * 100)
  );
  const pendingApprovals = approvals.filter((a) => a.status === "pending");

  function toggleAllowAddress(addr: string) {
    setAllowedAddrs((prev) =>
      prev.includes(addr) ? prev.filter((a) => a !== addr) : [...prev, addr]
    );
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey("policy");
    try {
      const res = await fetch("/api/agent/policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxPerTxUsd,
          dailyLimitUsd,
          allowedRecipients: allowedAddrs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await onUpdated({
          type: "error",
          text: data.error || "Failed to update on-chain policy.",
        });
      } else {
        setEditingPolicy(false);
        await onUpdated({
          type: "success",
          text: `On-chain SpendGuard updated: $${data.policy.maxPerTxUsd}/tx · $${data.policy.dailyLimitUsd}/24h · ${data.policy.allowedRecipients.length} allowlisted.`,
          explorerUrl: data.explorerUrl,
        });
      }
    } catch (err) {
      await onUpdated({
        type: "error",
        text: err instanceof Error ? err.message : "Network error updating policy.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleApprovalDecision(id: string, action: "approve" | "reject") {
    setBusyKey(`${id}-${action}`);
    try {
      const res = await fetch("/api/agent/approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        await onUpdated({
          type: "error",
          text: data.error || "Failed to process approval.",
        });
      } else {
        await onUpdated({
          type: "success",
          text:
            action === "approve"
              ? `Approved & settled $${data.approval.amountUsd.toFixed(2)} to ${data.approval.recipientName} on Stellar.`
              : `Rejected agent request ${id} — $0 spent.`,
          explorerUrl: data.receipt?.explorerUrl,
        });
      }
    } catch (err) {
      await onUpdated({
        type: "error",
        text: err instanceof Error ? err.message : "Network error.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function runAutonomousX402Checkout() {
    setBusyKey("x402");
    setUnlockedJson("");
    setTrace([
      {
        step: 1,
        title: `GET /api/agent/x402?service=${selectedService}`,
        status: "running",
        detail: "Agent requesting paid API resource without payment proof…",
      },
    ]);

    try {
      // STEP 1: Hit real HTTP 402 endpoint without proof
      const challengeRes = await fetch(
        `/api/agent/x402?service=${encodeURIComponent(selectedService)}`
      );
      const challengeBody = await challengeRes.json();
      const wwwAuth = challengeRes.headers.get("www-authenticate") || "";
      const ch = challengeBody.challenge;

      setTrace([
        {
          step: 1,
          title: `HTTP ${challengeRes.status} Payment Required (MPP Challenge)`,
          status: "warn",
          detail: `${ch.serviceName} costs $${ch.priceUsd.toFixed(2)} (₦${ch.priceNgn.toLocaleString()}) · ${wwwAuth.slice(0, 82)}…`,
        },
        {
          step: 2,
          title: "SpendGuard Risk-Based Policy Evaluation",
          status: "running",
          detail: "Checking kill-switch, vendor allowlist, per-tx cap, and 24h budget…",
        },
      ]);

      // STEP 2 & 3: Agent attempts payment through SpendGuard
      const payRes = await fetch("/api/agent/pay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientId: ch.recipientId,
          recipientAddress: ch.recipientAddress,
          recipientName: ch.recipientName,
          amountUsd: ch.priceUsd,
          purpose: `x402 MPP: ${ch.serviceName}`,
          simulateUnapproved: ch.unapprovedVendor,
        }),
      });
      const payData = await payRes.json();

      if (payData.decision === "REQUIRE_APPROVAL") {
        setTrace([
          {
            step: 1,
            title: `HTTP 402 Payment Required`,
            status: "warn",
            detail: `${ch.serviceName} requested $${ch.priceUsd.toFixed(2)} to ${ch.recipientName}.`,
          },
          {
            step: 2,
            title: "Decision: REQUIRE APPROVAL (HTTP 202 Queued)",
            status: "warn",
            detail: payData.error,
          },
        ]);
        setUnlockedJson(JSON.stringify(payData, null, 2));
        await onUpdated({
          type: "success",
          text: `SpendGuard held $${ch.priceUsd.toFixed(2)} for human review (${payData.approval.id}). Approve or reject below.`,
        });
        return;
      }

      if (!payRes.ok || payData.decision === "REJECT") {
        const cleanErr = friendlyError(
          payData.error,
          "Blocked by SpendGuard spending rules."
        );
        setTrace([
          {
            step: 1,
            title: `HTTP 402 Payment Required`,
            status: "warn",
            detail: `${ch.serviceName} requested $${ch.priceUsd.toFixed(2)}.`,
          },
          {
            step: 2,
            title: `Decision: REJECTED (${payData.code || "HTTP 402"})`,
            status: "err",
            detail: cleanErr,
          },
        ]);
        setUnlockedJson(JSON.stringify(payData, null, 2));
        await onUpdated({
          type: "error",
          text: cleanErr,
        });
        return;
      }

      // Autonomous ALLOW succeeded on-chain!
      const txHash = payData.receipt?.txHash || "";
      setTrace([
        {
          step: 1,
          title: "HTTP 402 Payment Required (MPP Challenge)",
          status: "ok",
          detail: `${ch.serviceName} · $${ch.priceUsd.toFixed(2)} required.`,
        },
        {
          step: 2,
          title: "Decision: ALLOW (Autonomous Policy Match)",
          status: "ok",
          detail: `Within $${policy.maxPerTxUsd.toFixed(2)}/tx cap & allowlisted merchant (${ch.recipientName}).`,
        },
        {
          step: 3,
          title: "Settled on Stellar Soroban + MPP Voucher Signed",
          status: "ok",
          detail: `Tx ${txHash.slice(0, 12)}… · Receipt ${payData.receipt?.id}`,
          explorerUrl: payData.receipt?.explorerUrl,
        },
        {
          step: 4,
          title: "Retrying API with X-Payment-Proof header…",
          status: "running",
          detail: "Verifying on-chain Stellar transaction hash…",
        },
      ]);

      // STEP 4: Retry paid API with X-Payment-Proof: txHash
      const unlockRes = await fetch(
        `/api/agent/x402?service=${encodeURIComponent(selectedService)}`,
        {
          headers: { "X-Payment-Proof": txHash },
        }
      );
      const unlockData = await unlockRes.json();

      setTrace([
        {
          step: 1,
          title: "HTTP 402 Payment Required (MPP Challenge)",
          status: "ok",
          detail: `${ch.serviceName} · $${ch.priceUsd.toFixed(2)} required.`,
        },
        {
          step: 2,
          title: "Decision: ALLOW (Autonomous Policy Match)",
          status: "ok",
          detail: `Within $${policy.maxPerTxUsd.toFixed(2)}/tx cap & allowlisted merchant (${ch.recipientName}).`,
        },
        {
          step: 3,
          title: "Settled on Stellar Soroban + MPP Voucher Signed",
          status: "ok",
          detail: `Tx ${txHash.slice(0, 12)}… · Receipt ${payData.receipt?.id}`,
          explorerUrl: payData.receipt?.explorerUrl,
        },
        {
          step: 4,
          title: "HTTP 200 OK · Paid Resource Unlocked",
          status: "ok",
          detail: `Live Stellar FX & corridor intelligence unlocked via verifiable tx proof.`,
        },
      ]);
      setUnlockedJson(JSON.stringify(unlockData, null, 2));
      await onUpdated({
        type: "success",
        text: `Autonomous x402 checkout complete: paid $${ch.priceUsd.toFixed(2)} on Stellar & unlocked ${ch.serviceName}.`,
        explorerUrl: payData.receipt?.explorerUrl,
      });
    } catch (err) {
      await onUpdated({
        type: "error",
        text: err instanceof Error ? err.message : "Autonomous checkout error.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  const curlSnippet = `curl -i "https://rabaz-pay.vercel.app/api/agent/x402?service=fx-oracle"\n# Returns HTTP 402 + WWW-Authenticate: MPP challenge\n\ncurl -X POST "https://rabaz-pay.vercel.app/api/agent/pay" \\\n  -H "Content-Type: application/json" \\\n  -d '{"recipientId":"tunde","amountUsd":0.25,"purpose":"FX Oracle Feed"}'`;

  return (
    <div className="space-y-6">
      {/* TOP: AUTONOMOUS FINANCIAL AGENT (MONITOR · REASON · NEGOTIATE · GROW) */}
      <AutonomousAgentSection
        rules={rules}
        logs={logs}
        contacts={contacts}
        rates={rates}
        liquidUsd={liquidUsd}
        onUpdated={onUpdated}
      />

      <div className="grid gap-6 lg:grid-cols-12">
      {/* LEFT: ON-CHAIN SPENDGUARD & POLICY EDITOR */}
      <div className="space-y-4 rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-6 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-700" />
            <h2 className="text-lg font-bold">On-Chain SpendGuard</h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              policy.frozen
                ? "bg-rose-50 text-rose-700"
                : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {policy.frozen ? "FROZEN" : "ACTIVE"}
          </span>
        </div>

        {/* Budget Meter */}
        <div className="rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-4">
          <div className="flex justify-between text-xs text-neutral-600">
            <span>Rolling 24h Agent Budget</span>
            <span className="tabular-nums font-semibold text-[#0a0f1e]">
              ${policy.spentTodayUsd.toFixed(2)} / ${policy.dailyLimitUsd.toFixed(2)}
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-neutral-200">
            <div
              className={`h-full transition-all ${
                policy.frozen ? "bg-rose-500" : "bg-emerald-600"
              }`}
              style={{ width: `${Math.max(spentPct, 3)}%` }}
            />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-[#e2e8f0] bg-white p-2.5">
              <div className="text-neutral-500">Auto-Approve Cap</div>
              <div className="tabular-nums font-bold">
                ${policy.maxPerTxUsd.toFixed(2)} / tx
              </div>
            </div>
            <div className="rounded-xl border border-[#e2e8f0] bg-white p-2.5">
              <div className="text-neutral-500">Allowlist</div>
              <div className="font-bold">
                {policy.allowedRecipients.length} Verified
              </div>
            </div>
          </div>
        </div>

        {/* Policy Editor Toggle + Form */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setEditingPolicy((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-xs font-semibold text-[#0a0f1e] transition hover:border-[#047857]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {editingPolicy ? "Close Policy Editor" : "Configure On-Chain Limits & Allowlist"}
          </button>

          {editingPolicy && (
            <form
              onSubmit={handleSavePolicy}
              className="space-y-3 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 text-xs"
            >
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <label className="block">
                  <span className="font-semibold text-neutral-700">
                    Per-Tx Cap (USD)
                  </span>
                  <input
                    type="number"
                    min={0.1}
                    step="0.25"
                    value={maxPerTxUsd}
                    onChange={(e) => setMaxPerTxUsd(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-1.5 text-sm tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-neutral-700">
                    24h Daily Cap (USD)
                  </span>
                  <input
                    type="number"
                    min={0.5}
                    step="0.5"
                    value={dailyLimitUsd}
                    onChange={(e) => setDailyLimitUsd(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-1.5 text-sm tabular-nums"
                  />
                </label>
              </div>

              <div>
                <span className="font-semibold text-neutral-700">
                  Approved Merchants (Allowlist)
                </span>
                <div className="mt-1.5 space-y-1.5">
                  {contacts.map((c) => {
                    const checked = allowedAddrs.includes(c.address);
                    return (
                      <label
                        key={c.id}
                        className="flex cursor-pointer items-center justify-between rounded-xl border border-[#e2e8f0] bg-white px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAllowAddress(c.address)}
                            className="accent-emerald-700"
                          />
                          <span className="font-semibold">{c.name}</span>
                        </div>
                        <span className="font-mono text-[10px] text-neutral-500">
                          {c.address.slice(0, 5)}…{c.address.slice(-4)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={busyKey !== null}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
              >
                {busyKey === "policy" ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Syncing to Soroban…
                  </>
                ) : (
                  "Save Policy On-Chain"
                )}
              </button>
            </form>
          )}
        </div>

        {/* 3-Tier Risk Authorization Guide */}
        <div className="space-y-1.5 rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-3.5 text-[11px]">
          <div className="font-semibold text-neutral-700">
            Risk-Based Authorization Rules
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-700">ALLOW</span>
            <span className="text-right text-neutral-500">
              Allowlisted + ≤ ${policy.maxPerTxUsd.toFixed(2)} → Auto-pay
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-800">APPROVAL</span>
            <span className="text-right text-neutral-500">
              Unknown vendor or &gt; ${policy.maxPerTxUsd.toFixed(2)} → Human review
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-rose-700">REJECT (402)</span>
            <span className="text-right text-neutral-500">
              Frozen or &gt; ${policy.dailyLimitUsd.toFixed(2)}/24h → Blocked
            </span>
          </div>
        </div>

        {/* Emergency Kill-Switch */}
        <button
          onClick={onToggleFreeze}
          disabled={busyKey !== null}
          className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold text-white transition ${
            policy.frozen
              ? "bg-emerald-700 hover:bg-emerald-800"
              : "bg-rose-600 hover:bg-rose-700"
          }`}
        >
          {policy.frozen ? (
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

      {/* RIGHT: AUTONOMOUS HTTP 402 CHECKOUT + PENDING APPROVALS + SDK */}
      <div className="space-y-5 lg:col-span-7">
        {/* Pending Human Approvals */}
        {pendingApprovals.length > 0 && (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-800" />
                <h3 className="text-sm font-bold text-amber-900">
                  Agent Requests Awaiting Your Approval ({pendingApprovals.length})
                </h3>
              </div>
            </div>

            {pendingApprovals.map((a) => (
              <div
                key={a.id}
                className="space-y-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold">{a.purpose}</div>
                    <div className="text-xs text-neutral-500">
                      To: <strong>{a.recipientName}</strong> ·{" "}
                      <span className="font-mono text-[11px]">
                        {a.recipientAddress.slice(0, 6)}…{a.recipientAddress.slice(-4)}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold tabular-nums">
                      ${a.amountUsd.toFixed(2)}
                    </div>
                    <div className="font-mono text-[10px] text-neutral-500">
                      {a.id}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-amber-800">{a.riskReason}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleApprovalDecision(a.id, "approve")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 sm:flex-initial"
                  >
                    {busyKey === `${a.id}-approve` ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve &amp; Pay on Stellar
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => handleApprovalDecision(a.id, "reject")}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 sm:flex-initial"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Live HTTP 402 Machine Payments Runner */}
        <div className="space-y-4 rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-emerald-700" />
                <h2 className="text-lg font-bold">
                  Autonomous HTTP 402 / MPP Checkout
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-neutral-500">
                Watch an AI agent hit a real paid API, receive an HTTP 402 challenge, evaluate
                SpendGuard, settle on Stellar Testnet, and unlock the response.
              </p>
            </div>
          </div>

          {/* Service Selector Grid */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {X402_SERVICES.map((svc) => (
              <button
                key={svc.id}
                type="button"
                onClick={() => setSelectedService(svc.id)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  selectedService === svc.id
                    ? "border-emerald-700 bg-emerald-50"
                    : "border-[#e2e8f0] bg-[#f4f6fb] hover:border-[#cbd5e1]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-bold">{svc.label}</span>
                  <span className="font-mono text-xs font-bold tabular-nums">
                    {svc.price}
                  </span>
                </div>
                <span className="mt-1 text-[11px] text-neutral-500">
                  {svc.badge}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={runAutonomousX402Checkout}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
          >
            {busyKey === "x402" ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" /> Running 402 Agent Checkout…
              </>
            ) : (
              <>
                <Play className="h-4 w-4" /> Run Autonomous 402 Checkout
              </>
            )}
          </button>

          {/* Live 4-Step Protocol Trace */}
          {trace.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#e2e8f0] bg-[#f4f6fb] p-3.5">
              {trace.map((t) => (
                <div
                  key={t.step}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[#e2e8f0] bg-white px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <span
                        className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                          t.status === "ok"
                            ? "bg-emerald-500"
                            : t.status === "warn"
                              ? "bg-amber-500"
                              : t.status === "err"
                                ? "bg-rose-500"
                                : "animate-pulse bg-neutral-400"
                        }`}
                      />
                      <span>
                        {t.step}. {t.title}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[11px] text-neutral-500">
                      {t.detail}
                    </p>
                  </div>
                  {t.explorerUrl && (
                    <a
                      href={t.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      Tx <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Raw Protocol Payload / Unlocked Response */}
          {unlockedJson && (
            <pre className="max-h-60 overflow-auto rounded-xl bg-[#0a0f1e] p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300">
              {unlockedJson}
            </pre>
          )}
        </div>

        {/* Copyable Developer API / cURL */}
        <div className="space-y-2.5 rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">
              Integrate Your Own AI Agent (HTTP 402 + MPP)
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(curlSnippet);
                setCopiedCurl(true);
                setTimeout(() => setCopiedCurl(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#cbd5e1] px-2.5 py-1 text-[11px] font-semibold text-neutral-600 hover:text-[#0a0f1e]"
            >
              {copiedCurl ? (
                <>
                  <Check className="h-3 w-3 text-emerald-600" /> Copied
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> Copy cURL
                </>
              )}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-[#0a0f1e] p-3.5 font-mono text-[11px] leading-relaxed text-neutral-300">
            {curlSnippet}
          </pre>
        </div>
      </div>
      </div>
    </div>
  );
}
