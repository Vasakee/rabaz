"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from "lucide-react";
import type { Contact, MilestoneContractRecord } from "@/lib/types";
import { friendlyError } from "@/lib/errors";

interface Props {
  contacts: Contact[];
  contracts: MilestoneContractRecord[];
  ngnPerUsd: number;
  onUpdated: (banner: { type: "ok" | "err"; text: string; url?: string }) => Promise<void> | void;
}

interface DraftMilestone {
  title: string;
  pct: number;
}

export function MilestoneContractsPanel({
  contacts,
  contracts,
  ngnPerUsd,
  onUpdated,
}: Props) {
  const [title, setTitle] = useState("Product Design & Web Build");
  const [contractorMode, setContractorMode] = useState<"contact" | "wallet">("contact");
  const [contractorId, setContractorId] = useState(contacts[0]?.id || "tunde");
  const [contractorAddress, setContractorAddress] = useState("");
  const [contractorName, setContractorName] = useState("");
  const [currency, setCurrency] = useState<"USD" | "NGN">("USD");
  const [totalAmount, setTotalAmount] = useState<number>(50);
  const [milestones, setMilestones] = useState<DraftMilestone[]>([
    { title: "Milestone 1: Design & Architecture", pct: 30 },
    { title: "Milestone 2: Core Implementation", pct: 40 },
    { title: "Milestone 3: QA & Final Handover", pct: 30 },
  ]);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const totalPct = milestones.reduce((sum, m) => sum + (Number(m.pct) || 0), 0);
  const pctValid =
    milestones.length > 0 &&
    milestones.every((m) => Number(m.pct) > 0) &&
    Math.round(totalPct * 100) === 10_000;

  const totalUsdPreview =
    currency === "NGN" ? totalAmount / Math.max(1, ngnPerUsd) : totalAmount;
  const totalNgnPreview =
    currency === "NGN" ? totalAmount : Math.round(totalAmount * ngnPerUsd);

  function addMilestone() {
    if (milestones.length >= 10) return;
    const remaining = Math.max(0, Number((100 - totalPct).toFixed(1)));
    setMilestones((prev) => [
      ...prev,
      { title: `Milestone ${prev.length + 1}`, pct: remaining > 0 ? remaining : 10 },
    ]);
  }

  function removeMilestone(idx: number) {
    if (milestones.length <= 1) return;
    setMilestones((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateMilestone(idx: number, patch: Partial<DraftMilestone>) {
    setMilestones((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, ...patch } : m))
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!pctValid) return;
    setBusyKey("create");
    try {
      const res = await fetch("/api/milestones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          contractorId: contractorMode === "contact" ? contractorId : undefined,
          contractorAddress:
            contractorMode === "wallet" ? contractorAddress.trim() : undefined,
          contractorName:
            contractorMode === "wallet" ? contractorName.trim() : undefined,
          currency,
          totalAmount,
          milestones,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await onUpdated({
          type: "err",
          text: friendlyError(data.error, "Could not lock this milestone contract. Please check your balance and try again."),
        });
      } else {
        await onUpdated({
          type: "ok",
          text: `Milestone contract "${data.contract.title}" locked on Stellar (${milestones.length} stages · $${data.contract.totalUsd.toFixed(2)})`,
          url: data.contract.explorerUrl,
        });
      }
    } catch (err) {
      await onUpdated({
        type: "err",
        text: err instanceof Error ? err.message : "Network error creating contract.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSettle(
    contractId: number,
    milestoneIndex: number,
    action: "approve" | "reject"
  ) {
    const key = `${contractId}-${milestoneIndex}-${action}`;
    setBusyKey(key);
    try {
      const res = await fetch("/api/milestones", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contractId, milestoneIndex, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        await onUpdated({
          type: "err",
          text: friendlyError(data.error, "Could not settle this milestone right now. Please try again."),
        });
      } else {
        const m = data.contract.milestones[milestoneIndex];
        await onUpdated({
          type: "ok",
          text:
            action === "approve"
              ? `Milestone met! Paid ${m.pct}% ($${m.amountUsd.toFixed(2)}) to ${data.contract.contractorName}.`
              : `Milestone not met. Contractor paid $0 — refunded ${m.pct}% ($${m.amountUsd.toFixed(2)}) back to your wallet.`,
          url: data.receipt?.explorerUrl,
        });
      }
    } catch (err) {
      await onUpdated({
        type: "err",
        text: err instanceof Error ? err.message : "Network error settling milestone.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Create Milestone Contract */}
      <form
        onSubmit={handleCreate}
        className="space-y-4 rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-6 lg:col-span-5"
      >
        <div>
          <h2 className="text-lg font-bold">Offer a Milestone Contract</h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Lock the full contract budget on Stellar Soroban. Release each percentage only when a milestone is met—unmet milestones pay $0 and refund straight back to you.
          </p>
        </div>

        <div className="space-y-3 text-xs">
          <label className="block">
            <span className="font-medium text-neutral-700">Contract Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="e.g. Mobile App Redesign"
              className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
            />
          </label>

          {/* Contractor mode toggle */}
          <div>
            <span className="font-medium text-neutral-700">Contractor</span>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setContractorMode("contact")}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  contractorMode === "contact"
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-[#cbd5e1] bg-[#f4f6fb] text-neutral-700"
                }`}
              >
                Saved Contact
              </button>
              <button
                type="button"
                onClick={() => setContractorMode("wallet")}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  contractorMode === "wallet"
                    ? "border-emerald-700 bg-emerald-700 text-white"
                    : "border-[#cbd5e1] bg-[#f4f6fb] text-neutral-700"
                }`}
              >
                Stellar Wallet (G...)
              </button>
            </div>
          </div>

          {contractorMode === "contact" ? (
            <label className="block">
              <select
                value={contractorId}
                onChange={(e) => setContractorId(e.target.value)}
                className="w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.handle})
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="space-y-2">
              <input
                value={contractorName}
                onChange={(e) => setContractorName(e.target.value)}
                placeholder="Contractor name (optional)"
                className="w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
              />
              <input
                value={contractorAddress}
                onChange={(e) => setContractorAddress(e.target.value)}
                required
                placeholder="Stellar G... public address"
                className="w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 font-mono text-xs"
              />
            </div>
          )}

          {/* Currency + Total */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className="font-medium text-neutral-700">Currency</span>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as "USD" | "NGN")}
                className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm"
              >
                <option value="USD">USD ($)</option>
                <option value="NGN">NGN (₦)</option>
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="font-medium text-neutral-700">
                Total Contract Value ({currency})
              </span>
              <input
                type="number"
                min={currency === "NGN" ? 1000 : 1}
                step="any"
                value={totalAmount}
                onChange={(e) => setTotalAmount(Number(e.target.value))}
                required
                className="mt-1 w-full rounded-xl border border-[#cbd5e1] bg-[#f4f6fb] px-3 py-2 text-sm tabular-nums"
              />
            </label>
          </div>
          <p className="text-[11px] text-neutral-500">
            ≈ ${totalUsdPreview.toFixed(2)} USD · ₦{Math.round(totalNgnPreview).toLocaleString()} NGN (live CoinGecko rate)
          </p>

          {/* Milestones Builder */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-neutral-700">
                Milestones ({milestones.length})
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  pctValid
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                Total: {totalPct}% {pctValid ? "✓" : "(must equal 100%)"}
              </span>
            </div>

            {milestones.map((m, idx) => {
              const stageUsd = (totalUsdPreview * (Number(m.pct) || 0)) / 100;
              const stageNgn = Math.round((totalNgnPreview * (Number(m.pct) || 0)) / 100);
              return (
                <div
                  key={idx}
                  className="space-y-2 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-2.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[#e2e8f0] bg-white text-[11px] font-bold text-neutral-600">
                      {idx + 1}
                    </span>
                    <input
                      value={m.title}
                      onChange={(e) => updateMilestone(idx, { title: e.target.value })}
                      placeholder={`Milestone ${idx + 1}`}
                      className="min-w-0 flex-1 rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-sm sm:text-xs"
                    />
                    {milestones.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMilestone(idx)}
                        aria-label="Remove milestone"
                        className="shrink-0 rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pl-8">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        step="0.5"
                        value={m.pct}
                        onChange={(e) =>
                          updateMilestone(idx, { pct: Number(e.target.value) })
                        }
                        className="w-20 rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1 text-right text-sm font-semibold tabular-nums sm:w-16 sm:text-xs"
                      />
                      <span className="text-xs font-semibold text-neutral-500">%</span>
                    </div>
                    <span className="text-[11px] text-neutral-500 tabular-nums">
                      ${stageUsd.toFixed(2)} · ₦{stageNgn.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}

            {milestones.length < 10 && (
              <button
                type="button"
                onClick={addMilestone}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add milestone
              </button>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={!pctValid || busyKey !== null}
          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busyKey === "create" ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" /> Locking on Stellar...
            </>
          ) : (
            <>
              <Lock className="h-4 w-4" /> Lock Milestone Contract on Stellar
            </>
          )}
        </button>
      </form>

      {/* Right: Active Milestone Contracts */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">Active Milestone Contracts</h2>
            <p className="text-xs text-neutral-500">
              Approve met milestones to release their exact %, or mark unmet milestones to refund immediately.
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-[#e2e8f0] bg-white px-3 py-1 text-xs font-semibold text-neutral-600">
            {contracts.length} contract{contracts.length === 1 ? "" : "s"}
          </span>
        </div>

        {contracts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center sm:p-8">
            <Lock className="mx-auto h-7 w-7 text-neutral-400" />
            <p className="mt-2 text-sm font-semibold text-neutral-700">
              No milestone contracts yet
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Create a contract to lock funds in Soroban escrow and pay per completed milestone.
            </p>
          </div>
        ) : (
          contracts.map((c) => {
            const paidPct = c.milestones
              .filter((m) => m.status === "paid")
              .reduce((s, m) => s + m.pct, 0);
            const rejectedPct = c.milestones
              .filter((m) => m.status === "rejected")
              .reduce((s, m) => s + m.pct, 0);
            const pendingPct = Math.max(0, 100 - paidPct - rejectedPct);

            return (
              <div
                key={c.id}
                className="space-y-4 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5"
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold leading-snug">{c.title}</h3>
                      {c.onChainId ? (
                        <span className="rounded-full bg-[#f4f6fb] px-2 py-0.5 font-mono text-[10px] font-semibold text-neutral-600">
                          On-Chain #{c.onChainId}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      Contractor:{" "}
                      <span className="font-semibold text-neutral-800">
                        {c.contractorName}
                      </span>{" "}
                      <span className="font-mono text-[11px]">
                        ({c.contractorAddress.slice(0, 6)}…{c.contractorAddress.slice(-4)})
                      </span>
                    </p>
                  </div>

                  <div className="flex items-baseline justify-between border-t border-[#e2e8f0] pt-2 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
                    <div>
                      <p className="text-base font-bold tabular-nums">
                        ${c.totalUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                      <p className="text-[11px] text-neutral-500 tabular-nums">
                        ≈ ₦{c.totalNgn.toLocaleString()}
                      </p>
                    </div>
                    {c.explorerUrl && (
                      <a
                        href={c.explorerUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline sm:mt-0.5"
                      >
                        Lock Tx <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#e2e8f0]">
                    {paidPct > 0 && (
                      <div
                        style={{ width: `${paidPct}%` }}
                        className="bg-emerald-600 transition-all"
                      />
                    )}
                    {rejectedPct > 0 && (
                      <div
                        style={{ width: `${rejectedPct}%` }}
                        className="bg-rose-500 transition-all"
                      />
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-neutral-500">
                    <span className="font-medium text-emerald-700">
                      Paid: {paidPct}%
                    </span>
                    <span className="font-medium text-rose-600">
                      Not Met / Refunded: {rejectedPct}%
                    </span>
                    <span>Locked: {pendingPct}%</span>
                  </div>
                </div>

                {/* Milestones list */}
                <div className="space-y-2">
                  {c.milestones.map((m) => {
                    const approveKey = `${c.id}-${m.index}-approve`;
                    const rejectKey = `${c.id}-${m.index}-reject`;
                    return (
                      <div
                        key={m.index}
                        className="flex flex-col gap-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 shrink-0 rounded-md border border-[#e2e8f0] bg-white px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-neutral-700">
                              {m.pct}%
                            </span>
                            <p className="text-sm font-semibold leading-snug">
                              {m.title}
                            </p>
                          </div>
                          <p className="mt-1 pl-9 text-xs text-neutral-500 tabular-nums sm:pl-0">
                            ${m.amountUsd.toFixed(2)} USD · ₦{m.amountNgn.toLocaleString()}
                          </p>
                        </div>

                        {m.status === "pending" ? (
                          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleSettle(c.id, m.index, "approve")}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50 sm:flex-initial sm:py-1.5"
                            >
                              {busyKey === approveKey ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              )}
                              Met · Pay {m.pct}%
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleSettle(c.id, m.index, "reject")}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 sm:flex-initial sm:py-1.5"
                            >
                              {busyKey === rejectKey ? (
                                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5" />
                              )}
                              Not Met · Refund
                            </button>
                          </div>
                        ) : m.status === "paid" ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                            </span>
                            {m.explorerUrl && (
                              <a
                                href={m.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
                              >
                                Tx <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                              <XCircle className="h-3.5 w-3.5" /> Not Met · Refunded
                            </span>
                            {m.explorerUrl && (
                              <a
                                href={m.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 hover:underline"
                              >
                                Tx <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
