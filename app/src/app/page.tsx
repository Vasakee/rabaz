import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Building2,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  Mic,
  ShieldCheck,
  Split,
} from "lucide-react";

const CONTRACT_ID =
  process.env.RABAZ_CONTRACT_ID ||
  "CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-[#0f172a]">
      {/* MINIMAL HEADER */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-10">
            <Link
              href="/"
              className="flex items-center gap-1.5 text-xl font-bold tracking-tight text-[#0f172a]"
            >
              <span>rabaz</span>
              <span className="h-2 w-2 rounded-xs bg-[#047857]" />
            </Link>

            <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
              <a href="#features" className="transition hover:text-[#0f172a]">
                Personal
              </a>
              <a href="#escrow" className="transition hover:text-[#0f172a]">
                Escrow &amp; Business
              </a>
              <a href="#agents" className="transition hover:text-[#0f172a]">
                AI Agents
              </a>
              <a href="#onchain" className="transition hover:text-[#0f172a]">
                On-Chain Proof
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/app?auth=1"
              className="hidden rounded-lg px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/app?auth=1"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#047857] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#065f46]"
            >
              Get started <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* HERO — CLEAN, TYPOGRAPHIC, ZERO GRADIENTS */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-20 sm:pt-16 lg:pt-24">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
            <div className="space-y-5 sm:space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-[#f7f8fa] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <span className="h-1.5 w-1.5 rounded-full bg-[#047857]" />
                Stellar Protocol 30 · Naira &amp; Global Stablecoins
              </div>

              <h1 className="text-3xl font-bold leading-[1.1] tracking-tight text-[#0f172a] sm:text-5xl lg:text-6xl">
                Money that listens,
                <br />
                splits, and protects itself.
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base lg:text-lg">
                Send to any Nigerian bank or Stellar wallet by typing or speaking. Split payouts
                automatically, lock milestone contracts in Soroban escrow, schedule recurring
                transfers, and enforce on-chain spending caps for AI agents.
              </p>

              <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Link
                  href="/app?auth=1"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#047857] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#065f46] sm:w-auto"
                >
                  Get started <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/app?tab=send"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-[#0f172a] transition hover:border-[#0f172a] sm:w-auto"
                >
                  Send to NGN Bank or Wallet
                </Link>
              </div>

              <div className="grid max-w-md grid-cols-3 gap-6 border-t border-slate-100 pt-6 text-xs">
                <div>
                  <div className="tabular-nums text-lg font-bold text-[#0f172a]">~5 sec</div>
                  <div className="text-slate-500">Final settlement</div>
                </div>
                <div>
                  <div className="tabular-nums text-lg font-bold text-[#0f172a]">&lt;$0.0001</div>
                  <div className="text-slate-500">Network fee</div>
                </div>
                <div>
                  <div className="tabular-nums text-lg font-bold text-[#047857]">100%</div>
                  <div className="text-slate-500">On-chain receipt</div>
                </div>
              </div>
            </div>

            {/* Right: Crisp Monochrome + Forest Emerald Receipt Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-[#f7f8fa] p-6">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#0f172a]">
                    <Mic className="h-3.5 w-3.5 text-[#047857]" /> Type or Voice Intent
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">Stellar Testnet</span>
                </div>

                <div className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-medium text-[#0f172a]">
                  “Send ₦15,500 to OPay 8031234568, split 20% to my Savings Vault”
                </div>

                <div className="mt-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <div>
                      <div className="font-semibold text-[#0f172a]">TUNDE ADEBAYO · OPay</div>
                      <div className="text-[11px] text-slate-500">80% · NIP Bank Transfer</div>
                    </div>
                    <div className="tabular-nums text-sm font-bold text-[#0f172a]">₦12,400</div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#047857]/25 bg-[#047857]/[0.05] px-4 py-3">
                    <div>
                      <div className="font-semibold text-[#065f46]">On-Chain Savings Vault</div>
                      <div className="text-[11px] text-[#047857]">20% · Atomic Split</div>
                    </div>
                    <div className="tabular-nums text-sm font-bold text-[#065f46]">₦3,100</div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#047857]">
                    <CheckCircle2 className="h-4 w-4" /> Settled via rabaz-core
                  </span>
                  <Link
                    href="/app"
                    className="inline-flex items-center gap-1 font-semibold text-[#0f172a] hover:text-[#047857]"
                  >
                    Try it live <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1: CORE CAPABILITIES — STRICT MONOCHROME + ONE ACCENT */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="max-w-2xl">
          <div className="text-xs font-semibold uppercase tracking-widest text-[#047857]">
            Everyday Wallet
          </div>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0f172a] sm:text-4xl">
            One account for local banks, global wallets, and automation.
          </h2>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-6">
          <Link
            href="/app?tab=voice"
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 transition hover:border-[#0f172a] md:col-span-3"
          >
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-[#0f172a]">
                <Mic className="h-5 w-5" />
              </div>
              <h3 className="mt-5 text-lg font-bold">Type or Speak to Pay</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Type a plain-English instruction or tap the microphone. Every command shows a clear
                recipient, FX rate, and split confirmation card before settling.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1 text-xs font-semibold text-[#047857]">
              Open Chat &amp; Voice <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>

          <Link
            href="/app?tab=send"
            className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 transition hover:border-[#0f172a] md:col-span-3"
          >
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-[#0f172a]">
                <Building2 className="h-5 w-5" />
              </div>
              <h3 className="mt-5 text-lg font-bold">Nigerian Banks &amp; Stellar Wallets</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Verify 10-digit NUBAN accounts across OPay, Kuda, PalmPay, Moniepoint, GTBank,
                Access, Zenith &amp; UBA—or transfer directly to any Stellar <code>G...</code>{" "}
                wallet address.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-1 text-xs font-semibold text-[#047857]">
              Send Money <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>

          <Link
            href="/app?tab=receive"
            className="group rounded-2xl border border-slate-200 bg-[#f7f8fa] p-6 transition hover:border-[#0f172a] md:col-span-2"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#0f172a] ring-1 ring-slate-200">
              <ArrowDownLeft className="h-4 w-4" />
            </div>
            <h3 className="mt-4 text-base font-bold">Receive Both Ways</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Share your Stellar address, a Virtual NGN deposit account, or a payment request link
              with live Horizon tracking.
            </p>
          </Link>

          <Link
            href="/app?tab=schedules"
            className="group rounded-2xl border border-slate-200 bg-[#f7f8fa] p-6 transition hover:border-[#0f172a] md:col-span-2"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#0f172a] ring-1 ring-slate-200">
              <CalendarClock className="h-4 w-4" />
            </div>
            <h3 className="mt-4 text-base font-bold">Scheduled Transfers</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Set daily, weekly, or monthly payouts to family, rent, or your Savings Vault—pause or
              run anytime.
            </p>
          </Link>

          <Link
            href="/app?tab=invoices"
            className="group rounded-2xl border border-slate-200 bg-[#f7f8fa] p-6 transition hover:border-[#0f172a] md:col-span-2"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-[#0f172a] ring-1 ring-slate-200">
              <FileText className="h-4 w-4" />
            </div>
            <h3 className="mt-4 text-base font-bold">Auto-Split Invoices</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Create checkout invoices that split collaborator shares and tax savings in a single
              atomic Stellar transaction.
            </p>
          </Link>
        </div>
      </section>

      {/* SECTION 2: SMART ESCROW */}
      <section id="escrow" className="border-y border-slate-200 bg-[#f7f8fa] py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#047857]">
              Conditional Smart Escrow
            </div>
            <h2 className="text-3xl font-bold tracking-tight text-[#0f172a] sm:text-4xl">
              Lock funds in Soroban until the work is actually delivered.
            </h2>
            <p className="text-base leading-relaxed text-slate-600">
              Instead of sending money blindly and hoping for delivery, lock tokens inside our
              Protocol 30 Soroban contract. Release with one click (automatically splitting
              collaborator and savings shares), or reclaim funds after the deadline.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/app?tab=escrow"
                className="inline-flex items-center gap-2 rounded-lg bg-[#0f172a] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" /> Open Escrow Vaults
              </Link>
              <Link
                href="/app?tab=invoices"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-[#0f172a] transition hover:border-[#0f172a]"
              >
                <Split className="h-3.5 w-3.5" /> Try Escrow Invoice
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <div className="font-mono text-xs font-semibold text-slate-500">
                    ESCROW · RBZ-1042
                  </div>
                  <div className="mt-0.5 text-base font-bold text-[#0f172a]">
                    Brand Identity &amp; Landing Page Sprint
                  </div>
                </div>
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-[#0f172a]">
                  Locked on Stellar
                </span>
              </div>

              <div className="my-5 grid grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-[#f7f8fa] p-4">
                  <div className="text-xs text-slate-500">Locked Amount</div>
                  <div className="mt-1 tabular-nums text-2xl font-bold">$12.00</div>
                  <div className="text-xs text-slate-500">≈ ₦18,600</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#f7f8fa] p-4">
                  <div className="text-xs text-slate-500">Release Split</div>
                  <div className="mt-1 text-sm font-bold text-[#0f172a]">85% Maya Studio</div>
                  <div className="text-xs font-semibold text-[#047857]">15% Savings Vault</div>
                </div>
              </div>

              <Link
                href="/app?tab=escrow"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#047857] py-3 text-xs font-semibold text-white transition hover:bg-[#065f46]"
              >
                Test Approve &amp; Release <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: AI AGENT SPENDGUARD (CHARCOAL CONTRAST BAND) */}
      <section id="agents" className="bg-[#0f172a] py-24 text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-400">
              <ShieldCheck className="h-4 w-4" /> On-Chain SpendGuard
            </div>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Autonomous AI payments with hard on-chain limits.
            </h2>
            <p className="text-base leading-relaxed text-slate-300">
              Connect AI agents to our HTTP <code>402</code> MPP payment endpoint while enforcing
              per-transaction caps, rolling 24-hour budgets, recipient allowlists, and an instant
              kill-switch directly inside <code>rabaz-core</code> on Stellar.
            </p>
            <div className="pt-2">
              <Link
                href="/app?tab=agents"
                className="inline-flex items-center gap-2 rounded-lg bg-[#047857] px-5 py-3 text-xs font-semibold text-white transition hover:bg-emerald-600"
              >
                <Bot className="h-4 w-4" /> Open 402 Agent Playground
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-800 bg-[#0b1120] p-6">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 font-mono text-xs">
                <span className="text-emerald-400">POST /api/agent/pay</span>
                <span className="text-slate-400">HTTP 402 · MPP · Soroban</span>
              </div>
              <pre className="mt-4 overflow-x-auto font-mono text-xs leading-relaxed text-slate-300">
{`{
  "recipientId": "tunde",
  "amountUsd": 0.50,
  "purpose": "Supplier invoice #42"
}

// On-chain Soroban SpendGuard:
//   [PASS] Kill-switch inactive
//   [PASS] Recipient allowlisted
//   [PASS] Within $1.25/tx & $5.00 daily cap
//   [SIGN] ed25519 MPP voucher + 5s settle`}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: VERIFIABLE ON-CHAIN RECORDS */}
      <section id="onchain" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[#047857]">
              Open Ledger
            </div>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0f172a]">
              Verified on Stellar Testnet.
            </h2>
          </div>
          <Link
            href="/app?tab=receipts"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[#047857] hover:underline"
          >
            View live receipts <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          <a
            href={`https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}`}
            target="_blank"
            rel="noreferrer"
            className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-[#0f172a]"
          >
            <div className="flex items-center justify-between font-mono text-xs text-slate-500">
              <span>CONTRACT · PROTOCOL 30</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#0f172a]" />
            </div>
            <h3 className="mt-3 text-base font-bold">rabaz-core</h3>
            <p className="mt-2 break-all font-mono text-[11px] text-slate-500">
              {CONTRACT_ID}
            </p>
          </a>

          <a
            href="https://stellar.expert/explorer/testnet/tx/638585c72749d49b9ef7ed37599831ca0d0a6fea1fd23e99d80ece98bccdf2e0"
            target="_blank"
            rel="noreferrer"
            className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-[#0f172a]"
          >
            <div className="flex items-center justify-between font-mono text-xs text-slate-500">
              <span>WASM DEPLOY</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#0f172a]" />
            </div>
            <h3 className="mt-3 text-base font-bold">16.9 KB Optimized WASM</h3>
            <p className="mt-2 text-xs text-slate-600">
              SAC token transfers for atomic splits, conditional escrow &amp; SpendGuard.
            </p>
          </a>

          <a
            href="https://stellar.expert/explorer/testnet/tx/92e7b30d044ebb85ddca74078de0c7f83fff7d725ae15125ccde635fc1825107"
            target="_blank"
            rel="noreferrer"
            className="group rounded-2xl border border-slate-200 bg-white p-6 transition hover:border-[#0f172a]"
          >
            <div className="flex items-center justify-between font-mono text-xs text-slate-500">
              <span>SPENDGUARD INIT</span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400 group-hover:text-[#0f172a]" />
            </div>
            <h3 className="mt-3 text-base font-bold">On-Chain Agent Policy</h3>
            <p className="mt-2 text-xs text-slate-600">
              Daily caps, recipient allowlist &amp; voice-controlled kill-switch live on Testnet.
            </p>
          </a>
        </div>
      </section>

      {/* SIMPLE FOOTER */}
      <footer className="border-t border-slate-200 bg-[#f7f8fa] py-12">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6">
          <div>
            <div className="flex items-center gap-1.5 text-lg font-bold tracking-tight text-[#0f172a]">
              <span>rabaz</span>
              <span className="h-2 w-2 rounded-xs bg-[#047857]" />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              rabaz.xyz · Built for Stellar Hacks: Full Orbit (2026)
            </p>
          </div>

          <Link
            href="/app?auth=1"
            className="inline-flex items-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#065f46]"
          >
            Get started <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </footer>
    </div>
  );
}
