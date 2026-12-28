"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bot,
  ExternalLink,
  Globe2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { friendlyError } from "@/lib/errors";
import type {
  AutonomousLogRecord,
  AutonomousRuleKind,
  AutonomousRuleRecord,
  Contact,
} from "@/lib/types";

interface Props {
  rules: AutonomousRuleRecord[];
  logs: AutonomousLogRecord[];
  contacts: Contact[];
  rates: {
    ngnPerUsd: number;
    kesPerUsd?: number;
    ghsPerUsd?: number;
    zarPerUsd?: number;
    usdPerXlm: number;
  };
  liquidUsd: number;
  onUpdated: (banner: {
    type: "success" | "error";
    text: string;
    explorerUrl?: string;
  }) => Promise<void> | void;
}

export function AutonomousAgentSection({
  rules,
  logs,
  contacts,
  rates,
  liquidUsd,
  onUpdated,
}: Props) {
  const [autoPilot, setAutoPilot] = useState(false);
  const [countdown, setCountdown] = useState(20);
  const [showBuilder, setShowBuilder] = useState(false);
  const [kind, setKind] = useState<AutonomousRuleKind>("idle_yield_sweep");
  const [name, setName] = useState("Sweep Idle Cash to Savings Vault");
  const [targetCurrency, setTargetCurrency] = useState<"NGN" | "KES" | "GHS" | "ZAR">("NGN");
  const [targetRate, setTargetRate] = useState<number>(Math.max(1000, rates.ngnPerUsd - 20));
  const [minIdleUsd, setMinIdleUsd] = useState<number>(100);
  const [amountUsd, setAmountUsd] = useState<number>(0.5);
  const [recipientId, setRecipientId] = useState<string>("savings");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const runningRef = useRef(false);

  async function runCycle(ruleId?: string) {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusyKey(ruleId ? `run-${ruleId}` : "cycle");
    try {
      const res = await fetch("/api/agent/autonomous", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_cycle", ruleId }),
      });
      const data = await res.json();
      if (!res.ok) {
        await onUpdated({
          type: "error",
          text: friendlyError(data.error, "Autonomous cycle failed."),
        });
      } else {
        const firstExec = (data.logs || []).find(
          (l: AutonomousLogRecord) => l.decision === "EXECUTED"
        );
        await onUpdated({
          type: "success",
          text:
            data.executedCount > 0
              ? `Autonomous cycle complete: ${data.executedCount} rule${data.executedCount === 1 ? "" : "s"} executed on Stellar Testnet.`
              : data.message ||
                "Autonomous cycle complete: monitored live rates & balance — holding funds safely.",
          explorerUrl: firstExec?.explorerUrl,
        });
      }
    } catch (err) {
      await onUpdated({
        type: "error",
        text: friendlyError(err, "Could not run autonomous cycle."),
      });
    } finally {
      runningRef.current = false;
      setBusyKey(null);
    }
  }

  // Real autonomous Auto-Pilot monitoring loop (runs every 20s when enabled)
  useEffect(() => {
    if (!autoPilot) {
      setCountdown(20);
      return;
    }
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void runCycle();
          return 20;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPilot]);

  async function createRule(payload: {
    kind: AutonomousRuleKind;
    name: string;
    targetCurrency?: "NGN" | "KES" | "GHS" | "ZAR";
    targetRate?: number;
    minIdleUsd?: number;
    amountUsd: number;
    recipientId: string;
  }) {
    setBusyKey("create-rule");
    try {
      const res = await fetch("/api/agent/autonomous", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        await onUpdated({
          type: "error",
          text: friendlyError(data.error, "Could not create autonomous rule."),
        });
      } else {
        setShowBuilder(false);
        await onUpdated({
          type: "success",
          text: `Armed autonomous goal: "${data.rule.name}". Tap 'Run Cycle Now' or turn on Auto-Pilot.`,
        });
      }
    } catch (err) {
      await onUpdated({
        type: "error",
        text: friendlyError(err),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function toggleRule(id: string, active: boolean) {
    setBusyKey(`toggle-${id}`);
    try {
      await fetch("/api/agent/autonomous", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", ruleId: id, active }),
      });
      await onUpdated({
        type: "success",
        text: active ? "Autonomous rule resumed." : "Autonomous rule paused.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function removeRule(id: string) {
    setBusyKey(`del-${id}`);
    try {
      await fetch(`/api/agent/autonomous?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await onUpdated({
        type: "success",
        text: "Autonomous rule removed.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-5 rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-6">
      {/* Header + Auto-Pilot Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-emerald-700" />
            <h2 className="text-lg font-bold">Autonomous Financial Agent</h2>
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Not a chatbot — monitors your live balance &amp; 4 African FX corridors, reasons over
            your rules, negotiates quotes, and executes on Stellar within SpendGuard limits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoPilot((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              autoPilot
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-[#cbd5e1] bg-[#f4f6fb] text-[#0a0f1e]"
            }`}
          >
            <Activity className={`h-3.5 w-3.5 ${autoPilot ? "animate-pulse" : ""}`} />
            {autoPilot ? `Auto-Pilot ON (${countdown}s)` : "Activate Auto-Pilot"}
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => runCycle()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
          >
            {busyKey === "cycle" ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Run Cycle Now
          </button>
        </div>
      </div>

      {/* Clear 3-Step Activation Guide */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] p-3 sm:grid-cols-3">
        <div
          className={`flex items-start gap-2.5 rounded-xl p-2.5 text-xs ${
            rules.length === 0 ? "border border-emerald-200 bg-emerald-50" : "bg-white border border-[#e2e8f0]"
          }`}
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-[10px] font-bold text-white">
            1
          </span>
          <div>
            <div className="font-bold text-[#0a0f1e]">Choose a Rule</div>
            <div className="text-[11px] text-neutral-500">
              {rules.length === 0
                ? "Tap any 1-click goal below to set your rule."
                : `${rules.length} rule${rules.length === 1 ? "" : "s"} armed ✓`}
            </div>
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-2.5 text-xs">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-[10px] font-bold text-white">
            2
          </span>
          <div>
            <div className="font-bold text-[#0a0f1e]">Set SpendGuard Cap</div>
            <div className="text-[11px] text-neutral-500">
              Agent can never exceed your on-chain limit below.
            </div>
          </div>
        </div>

        <div
          className={`flex items-start gap-2.5 rounded-xl p-2.5 text-xs ${
            rules.length > 0 && !autoPilot
              ? "border border-emerald-200 bg-emerald-50"
              : "bg-white border border-[#e2e8f0]"
          }`}
        >
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-[10px] font-bold text-white">
            3
          </span>
          <div>
            <div className="font-bold text-[#0a0f1e]">Activate Auto-Pilot</div>
            <div className="text-[11px] text-neutral-500">
              {autoPilot
                ? `Active — monitoring every 20s (${countdown}s) ✓`
                : "Tap 'Activate Auto-Pilot' or 'Run Cycle Now'."}
            </div>
          </div>
        </div>
      </div>

      {/* Live Multi-Country African FX + Liquid Capital Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-[#e2e8f0] bg-[#f4f6fb] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            Liquid Wallet
          </div>
          <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-700">
            ${liquidUsd.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-[#e2e8f0] bg-[#f4f6fb] p-3">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            <Globe2 className="h-3 w-3" /> Nigeria (NGN)
          </div>
          <div className="mt-0.5 text-sm font-bold tabular-nums">
            ₦{rates.ngnPerUsd.toLocaleString()}/$
          </div>
        </div>
        <div className="rounded-xl border border-[#e2e8f0] bg-[#f4f6fb] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            Kenya (KES)
          </div>
          <div className="mt-0.5 text-sm font-bold tabular-nums">
            KSh {(rates.kesPerUsd || 129).toFixed(1)}/$
          </div>
        </div>
        <div className="rounded-xl border border-[#e2e8f0] bg-[#f4f6fb] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            Ghana (GHS)
          </div>
          <div className="mt-0.5 text-sm font-bold tabular-nums">
            ₵{(rates.ghsPerUsd || 15.2).toFixed(2)}/$
          </div>
        </div>
        <div className="col-span-2 rounded-xl border border-[#e2e8f0] bg-[#f4f6fb] p-3 sm:col-span-1">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            S. Africa (ZAR)
          </div>
          <div className="mt-0.5 text-sm font-bold tabular-nums">
            R{(rates.zarPerUsd || 18.1).toFixed(2)}/$
          </div>
        </div>
      </div>

      {/* 1-Click Autonomous Goal Templates */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-neutral-700">
            1-Click Autonomous Goals (Grow · Convert · Negotiate)
          </span>
          <button
            type="button"
            onClick={() => setShowBuilder((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            {showBuilder ? "Hide Custom Rule" : "Custom Rule"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() =>
              createRule({
                kind: "idle_yield_sweep",
                name: "Idle-Cash Yield Sweep → Savings Vault",
                minIdleUsd: 100,
                amountUsd: 0.5,
                recipientId: "savings",
              })
            }
            className="flex flex-col items-start rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-left transition hover:border-emerald-700"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <TrendingUp className="h-3.5 w-3.5" /> Put Idle Funds to Work
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              Whenever balance &gt; $100, auto-sweep $0.50 into Savings Vault.
            </p>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() =>
              createRule({
                kind: "fx_rate_trigger",
                name: `Favourable NGN FX Trigger (≥ ₦${Math.max(1000, rates.ngnPerUsd - 20)}/$)`,
                targetCurrency: "NGN",
                targetRate: Math.max(1000, rates.ngnPerUsd - 20),
                amountUsd: 0.4,
                recipientId: "tunde",
              })
            }
            className="flex flex-col items-start rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-left transition hover:border-emerald-700"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <Globe2 className="h-3.5 w-3.5" /> African FX Rate Trigger
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              Auto-convert &amp; pay $0.40 when live USD/NGN hits target rate.
            </p>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() =>
              createRule({
                kind: "a2a_best_quote",
                name: "Agent-to-Agent Best-Quote Settlement",
                amountUsd: 0.5,
                recipientId: "maya",
              })
            }
            className="flex flex-col items-start rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-left transition hover:border-emerald-700"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <Bot className="h-3.5 w-3.5" /> Agent-to-Agent Negotiation
            </div>
            <p className="mt-1 text-[11px] text-neutral-500">
              Compare 2 providers, pick lowest quote, settle via Stellar MPP.
            </p>
          </button>
        </div>
      </div>

      {/* Custom Rule Builder */}
      {showBuilder && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void createRule({
              kind,
              name,
              targetCurrency: kind === "fx_rate_trigger" ? targetCurrency : undefined,
              targetRate: kind === "fx_rate_trigger" ? targetRate : undefined,
              minIdleUsd: kind === "idle_yield_sweep" ? minIdleUsd : undefined,
              amountUsd,
              recipientId,
            });
          }}
          className="space-y-3 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] p-4 text-xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-semibold text-neutral-700">Goal Strategy</span>
              <select
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as AutonomousRuleKind;
                  setKind(next);
                  if (next === "idle_yield_sweep") {
                    setName("Sweep Idle Cash to Savings Vault");
                    setRecipientId("savings");
                  } else if (next === "fx_rate_trigger") {
                    setName(`Auto-Convert on Favourable ${targetCurrency} Rate`);
                    setRecipientId("tunde");
                  } else {
                    setName("Agent-to-Agent Best-Quote Negotiation");
                    setRecipientId("maya");
                  }
                }}
                className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm"
              >
                <option value="idle_yield_sweep">Idle-Funds Yield Sweep</option>
                <option value="fx_rate_trigger">Favourable African FX Trigger</option>
                <option value="a2a_best_quote">Agent-to-Agent Quote Negotiation</option>
              </select>
            </label>

            <label className="block">
              <span className="font-semibold text-neutral-700">Rule Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {kind === "idle_yield_sweep" && (
              <label className="block">
                <span className="font-semibold text-neutral-700">
                  Keep Liquid Floor ($)
                </span>
                <input
                  type="number"
                  min={10}
                  value={minIdleUsd}
                  onChange={(e) => setMinIdleUsd(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm tabular-nums"
                />
              </label>
            )}

            {kind === "fx_rate_trigger" && (
              <>
                <label className="block">
                  <span className="font-semibold text-neutral-700">Country Corridor</span>
                  <select
                    value={targetCurrency}
                    onChange={(e) => {
                      const c = e.target.value as "NGN" | "KES" | "GHS" | "ZAR";
                      setTargetCurrency(c);
                      setTargetRate(
                        c === "KES"
                          ? Math.round((rates.kesPerUsd || 129) - 2)
                          : c === "GHS"
                            ? Number(((rates.ghsPerUsd || 15.2) - 0.5).toFixed(1))
                            : c === "ZAR"
                              ? Number(((rates.zarPerUsd || 18.1) - 0.5).toFixed(1))
                              : Math.max(1000, rates.ngnPerUsd - 20)
                      );
                    }}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm"
                  >
                    <option value="NGN">Nigeria (NGN)</option>
                    <option value="KES">Kenya (KES)</option>
                    <option value="GHS">Ghana (GHS)</option>
                    <option value="ZAR">South Africa (ZAR)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-neutral-700">
                    Trigger When ≥ ({targetCurrency}/$)
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={targetRate}
                    onChange={(e) => setTargetRate(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm tabular-nums"
                  />
                </label>
              </>
            )}

            <label className="block">
              <span className="font-semibold text-neutral-700">Amount per Run (USD)</span>
              <input
                type="number"
                min={0.1}
                step="0.05"
                value={amountUsd}
                onChange={(e) => setAmountUsd(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm tabular-nums"
              />
            </label>

            <label className="block">
              <span className="font-semibold text-neutral-700">Destination</span>
              <select
                value={recipientId}
                onChange={(e) => setRecipientId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-white px-3 py-2 text-sm"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <button
            type="submit"
            disabled={busyKey !== null}
            className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Arm Autonomous Rule
          </button>
        </form>
      )}

      {/* Active Rules + Live Autonomous Decision Log */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Rules List */}
        <div className="space-y-2.5 lg:col-span-6">
          <div className="text-xs font-bold text-neutral-700">
            Armed Rules ({rules.length})
          </div>
          {rules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#cbd5e1] p-5 text-center text-xs text-neutral-500">
              Tap any 1-click goal above to arm your autonomous agent.
            </div>
          ) : (
            rules.map((r) => (
              <div
                key={r.id}
                className="space-y-2 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold leading-snug">{r.name}</div>
                    <div className="mt-0.5 text-[11px] text-neutral-500">
                      ${r.amountUsd.toFixed(2)} / run · Executed{" "}
                      <strong>{r.runCount}×</strong> (${r.totalMovedUsd.toFixed(2)} moved)
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => runCycle(r.id)}
                      title="Evaluate & execute this rule now"
                      className="rounded-lg bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                    >
                      {busyKey === `run-${r.id}` ? "…" : "Run"}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => toggleRule(r.id, !r.active)}
                      title={r.active ? "Pause rule" : "Resume rule"}
                      className="rounded-lg border border-[#cbd5e1] bg-white p-1 text-neutral-600"
                    >
                      {r.active ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => removeRule(r.id)}
                      title="Delete rule"
                      className="rounded-lg border border-[#cbd5e1] bg-white p-1 text-neutral-500 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {r.lastOutcome && (
                  <p className="rounded-lg border border-[#e2e8f0] bg-white px-2.5 py-1.5 text-[11px] text-neutral-600">
                    {r.lastOutcome}
                    {r.lastExplorerUrl && (
                      <>
                        {" "}
                        <a
                          href={r.lastExplorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-semibold text-emerald-700 hover:underline"
                        >
                          Tx <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
            ))
          )}
        </div>

        {/* Live Reasoning & Execution Log */}
        <div className="space-y-2.5 lg:col-span-6">
          <div className="text-xs font-bold text-neutral-700">
            Live Agent Reasoning &amp; Outcomes ({logs.length})
          </div>
          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#cbd5e1] p-5 text-center text-xs text-neutral-500">
              Run an autonomous cycle to watch the agent reason over live rates, check SpendGuard,
              and settle on Stellar.
            </div>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {logs.slice(0, 10).map((l) => (
                <div
                  key={l.id}
                  className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold">{l.ruleName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        l.decision === "EXECUTED"
                          ? "bg-emerald-50 text-emerald-700"
                          : l.decision === "HOLDING"
                            ? "bg-neutral-200 text-neutral-700"
                            : l.decision === "REQUIRE_APPROVAL"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {l.decision}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-neutral-600">
                    {l.reasoning}
                  </p>
                  {l.explorerUrl && (
                    <a
                      href={l.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
                    >
                      Verify on Stellar Expert <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
