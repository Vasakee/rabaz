# rabaz (`rabaz.xyz`)

**Money that listens, splits, and protects itself — settled in 5 seconds on Stellar Protocol 30.**

* **Live Demo:** https://rabaz-pay.vercel.app/
* **Live App Workspace:** https://rabaz-pay.vercel.app/app
* **Stellar Testnet Contract (`rabaz-core`):** [`CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3`](https://stellar.expert/explorer/testnet/contract/CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3)

Built for **Stellar Hacks: Full Orbit (2026)** on **Protocol 30 ("Bell")**.

---

## What It Does
**rabaz** is a programmable consumer, business, and AI-agent payment wallet built natively on **Stellar Protocol 30**. Instead of static one-shot transfers or centralized "pilot limits," every payment can be spoken or typed, atomically split across recipients and savings, locked in conditional Soroban escrow, scheduled with human-in-the-loop permission, or executed by an AI agent under cryptographic on-chain guardrails.

### Key Features
1. **Type & Voice to Pay (`Chat & Voice`):** Speak or type plain-English payment instructions in USD or ₦ Naira (with browser Web Speech API + digit-by-digit voice readback). Every command renders a *"Know Before You Pay"* confirmation card before any funds move.
2. **Nigerian Banks (Paystack NIP) & Any Stellar Wallet (`Send`):** Verify real 10-digit NUBAN accounts across 10 major Nigerian banks (OPay, PalmPay, Kuda, Moniepoint, GTBank, Access, Zenith, UBA, First Bank, Wema) via Paystack, or send directly to any 56-character Stellar `G...` wallet—with an optional **Auto-Save Split %** slider settled in the same atomic transaction.
3. **Receive Both Ways (`Receive`):** 1-step email onboarding automatically generates and funds a unique Stellar Testnet wallet via Friendbot, displays live **Horizon Testnet** incoming deposits, and creates shareable payment request links (`/app?payTo=G...&amount=...`).
4. **Exact-Time Agent Scheduling with Human-in-the-Loop Permission (`Schedules`):** Schedule one-time or recurring (daily/weekly/monthly) payouts for an exact date and time. When the timer reaches `0`, the agent pauses and pops up an **Agent Asking Permission** banner (`Approve & Pay on Stellar` or `Decline`)—nothing leaves your wallet without approval.
5. **On-Chain Milestone Escrow Contracts & Auto-Split Invoices (`Escrow` & `Invoices`):** Lock an entire contract budget on Soroban divided into percentage-based milestones summing to `100%` (`10,000 bps`). Release each percentage only when a milestone is met (`approve_milestone`); unmet milestones pay `$0` and immediately refund back to the client (`reject_milestone`). Also supports single-release conditional escrow and payable invoice links.
6. **Agentic Payments — HTTP 402 / MPP + On-Chain SpendGuard (`AI Agents`):**
   * Real `GET /api/agent/x402` endpoint issuing genuine `HTTP 402 Payment Required` (`WWW-Authenticate: MPP`) challenges and unlocking live data upon `X-Payment-Proof: <stellar_tx_hash>`.
   * **3-Tier Risk-Based Authorization (`ALLOW` / `REQUIRE_APPROVAL` / `REJECT 402`)**: Allowlisted merchants within per-tx cap settle autonomously on-chain; unknown vendors or over-cap amounts queue for 1-click human approval; frozen agents or over-24h-budget requests are blocked.
   * Live **On-Chain SpendGuard Policy Editor** (`set_agent_policy`) + instant **Emergency Kill-Switch** (`set_agent_frozen`).
7. **Live Market FX Rates, Neon Postgres & Open Receipts (`Receipts`):** Real-time `XLM/USD` and `USD/NGN` pricing from CoinGecko, persistent **Neon Postgres** storage on Vercel (with automatic local `node:sqlite` fallback), Light & Pure-Dark mode, mobile-first navigation, and clickable **Stellar Expert** proof-of-payment receipts.

---

## Architecture

```mermaid
flowchart LR
    U["User / AI Agent\n(Type · Voice · HTTP 402)"] --> APP["Next.js 15 App\n(Pure @stellar/stellar-sdk)"]
    APP --> FX["CoinGecko Live FX\n(XLM/USD · USD/NGN)"]
    APP --> SC["rabaz-core Soroban Contract\n(Protocol 30 · Testnet)"]
    SC --> SPLIT["Atomic Multi-Split\n(SAC Token Transfers)"]
    SC --> ESC["Conditional Smart Escrow\n(Lock · Release · Refund)"]
    SC --> GUARD["On-Chain SpendGuard\n(Caps · Allowlist · Kill-Switch)"]
    APP --> PS["Paystack NUBAN & NIP\n(Nigerian Bank Payouts)"]
```

### Protocol 30 Soroban Contract (`contracts/rabaz-core`)
* **SDK / Toolchain:** `soroban-sdk 30.0.0`, `stellar-cli 30.0.1`, `wasm32v1-none` (`23,642 bytes` optimized)
* **Exported Functions (16):** `initialize`, `execute_split_payment`, `create_escrow`, `release_escrow`, `refund_escrow`, `create_milestone_contract`, `approve_milestone`, `reject_milestone`, `get_milestone_contract`, `set_agent_policy`, `set_agent_frozen`, `agent_pay`, `get_escrow`, `get_agent_policy`, `get_receipt`, `get_stats`.
* **Unit Tests (`14/14` passing):** Real `StellarAssetClient` token balance verification across atomic splits, rounding remainder distribution, invalid split/amount rejections, double-initialization guard, escrow create/release/double-release, deadline refund, full 3-stage milestone lifecycle (approve/reject/refund/double-settle guard), and SpendGuard + unauthorized overwrite + kill-switch enforcement.

---

## Live Stellar Testnet Verification (Protocol 30 "Bell")
* **Contract ID:** [`CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3`](https://stellar.expert/explorer/testnet/contract/CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3)
* **WASM Hash:** `07f223d9a02adc8a29d2e67102d2805269ded2a8789e4da5be734bfae8b878de`
* **Deploy Tx:** [`f75acc7ed42aa1cc75bf80f654ad9b3f914124770a3fa3cd35fdb309e0e9990f`](https://stellar.expert/explorer/testnet/tx/f75acc7ed42aa1cc75bf80f654ad9b3f914124770a3fa3cd35fdb309e0e9990f)
* **Initialize Tx:** [`f9dc304963f0d7804c0bd482013ee71710a628261f5b65c65964beab30abed7c`](https://stellar.expert/explorer/testnet/tx/f9dc304963f0d7804c0bd482013ee71710a628261f5b65c65964beab30abed7c)
* **SpendGuard Policy Tx:** [`814e51a0f6b4125342bebe694b7f7b9218362741087e13edc4d19fd022138d0b`](https://stellar.expert/explorer/testnet/tx/814e51a0f6b4125342bebe694b7f7b9218362741087e13edc4d19fd022138d0b)
* **Live HTTP 402 / MPP Agent Checkout Tx:** [`351af1bd23bc2b2aab22d01a5b85a59b7d4adb4a652ff868f5ddae7277304809`](https://stellar.expert/explorer/testnet/tx/351af1bd23bc2b2aab22d01a5b85a59b7d4adb4a652ff868f5ddae7277304809)

---

## How to Run Locally

### Prerequisites
* Node.js `>= 22.12` (uses built-in `node:sqlite`)
* Rust + `wasm32v1-none` target (`rustup target add wasm32v1-none`)
* Stellar CLI `30.0.1`

### 1. Run Soroban Contract Unit Tests
```bash
npm run contract:test
```

### 2. Start the Web App (Zero-Config Local Run)
```bash
npm --prefix app install && npm run dev
```
Open **http://localhost:3001** (landing page) or **http://localhost:3001/app** (live wallet).
* **Works out of the box without `.env.local`:** Public Stellar Testnet contract defaults (`CDFYLHFX...`) and built-in `node:sqlite` are pre-wired. Sign in with any email to auto-provision and fund a live Testnet wallet via Friendbot, then run real on-chain Splits, Milestone Escrow Contracts, Escrows, and Schedules immediately.
* **Full AI Agent / Paystack / Neon Postgres locally:** Copy `app/.env.example` to `app/.env.local` and supply `RABAZ_ADMIN_SECRET`, `RABAZ_AGENT_SECRET`, `PAYSTACK_SECRET_KEY`, and `DATABASE_URL` — or test the fully configured live deployment at **https://rabaz-pay.vercel.app/**.

### Optional Environment Variables (`app/.env.local`)
To run your own Testnet instance locally, run `npm run contract:deploy:testnet` (which deploys `rabaz-core`, funds Testnet accounts via Friendbot, and writes `app/.env.local`), then add:
* `RABAZ_ADMIN_SECRET` & `RABAZ_AGENT_SECRET` — Testnet signing keys for pure `@stellar/stellar-sdk` RPC submission.
* `PAYSTACK_SECRET_KEY` — Paystack Test (`sk_test_...`) or Live secret key to enable real Nigerian bank NUBAN verification & NIP transfers.
* `RABAZ_SESSION_SECRET` — Random secret for signing `HttpOnly` session cookies.

---

## Honest Status (Testnet vs. Production)
* **100% Live & Verified:** Protocol 30 Soroban contract on Stellar Testnet, real SAC token transfers for atomic splits, escrow lock/release/refund, on-chain SpendGuard + kill-switch, per-user Friendbot-funded Stellar wallets, live CoinGecko FX rates, live Horizon incoming deposits, and live Paystack NUBAN/Transfer API integration.
* **Testnet Scope:** All on-chain transfers use free Stellar Testnet XLM. Paystack Live Mode third-party bank payouts require a CAC-registered Paystack business account; Paystack Test Mode (`sk_test_...`) allows full Transfer API verification without real fiat movement.
