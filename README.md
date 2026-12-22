# rabaz (`rabaz.xyz`)

**Money that listens, splits, and protects itself — settled in 5 seconds on Stellar Protocol 30.**

* **Live Demo:** https://app-psi-six-55.vercel.app/
* **Live App Workspace:** https://app-psi-six-55.vercel.app/app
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
5. **Conditional Smart Escrow & Auto-Split Invoices (`Escrow` & `Invoices`):** Lock real tokens inside `rabaz-core` until delivery is approved (with automatic collaborator/tax splits on release, or deadline refund).
6. **On-Chain AI Agent SpendGuard (`AI Agents` — `POST /api/agent/pay`):** HTTP `402` MPP ed25519 voucher endpoint where `rabaz-core` enforces per-transaction caps, rolling 24-hour daily budgets, recipient allowlists, and a voice-controlled kill-switch (`set_agent_frozen`) on-chain.
7. **Live Market FX Rates & Open Receipts (`Receipts`):** Real-time `XLM/USD` and `USD/NGN` pricing from CoinGecko, persistent SQLite storage (`node:sqlite`), Light & Pure-Dark mode, and clickable **Stellar Expert** proof-of-payment receipts.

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
* **SDK / Toolchain:** `soroban-sdk 30.0.0`, `stellar-cli 30.0.1`, `wasm32v1-none` (`16,983 bytes` optimized)
* **Exported Functions (12):** `initialize`, `execute_split_payment`, `create_escrow`, `release_escrow`, `refund_escrow`, `set_agent_policy`, `set_agent_frozen`, `agent_pay`, `get_escrow`, `get_agent_policy`, `get_receipt`, `get_stats`.
* **Unit Tests (`14/14` passing):** Real `StellarAssetClient` token balance verification across atomic splits, rounding remainder distribution, invalid split/amount rejections, double-initialization guard, escrow create/release/double-release, deadline refund, and SpendGuard + unauthorized overwrite + kill-switch enforcement.

---

## Live Stellar Testnet Verification (Protocol 30 "Bell")
* **Contract ID:** [`CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3`](https://stellar.expert/explorer/testnet/contract/CDFYLHFXM35WXHBTA3PTCSOPXUXUQAAO4DZS5S4SZ42ZVEBXKFMFCXQ3)
* **WASM Hash:** `1afce11fbfde10206fa57b2170b5106906d75b21f8542f4cc2428648043de362`
* **Deploy Tx:** [`638585c72749d49b9ef7ed37599831ca0d0a6fea1fd23e99d80ece98bccdf2e0`](https://stellar.expert/explorer/testnet/tx/638585c72749d49b9ef7ed37599831ca0d0a6fea1fd23e99d80ece98bccdf2e0)
* **Initialize Tx:** [`a5ffd3ac77a7a57e468e6287c6cbb2b8d1b945619f4d00998dd2dc261ce0a758`](https://stellar.expert/explorer/testnet/tx/a5ffd3ac77a7a57e468e6287c6cbb2b8d1b945619f4d00998dd2dc261ce0a758)
* **SpendGuard Policy Tx:** [`92e7b30d044ebb85ddca74078de0c7f83fff7d725ae15125ccde635fc1825107`](https://stellar.expert/explorer/testnet/tx/92e7b30d044ebb85ddca74078de0c7f83fff7d725ae15125ccde635fc1825107)
* **Live Atomic Multi-Split Tx (80% / 20% in 5.2s):** [`d96d9d60a11c8ab9a6ebc649d954b8ed1ecb782d8f7bcb1ec837508b290b1a8c`](https://stellar.expert/explorer/testnet/tx/d96d9d60a11c8ab9a6ebc649d954b8ed1ecb782d8f7bcb1ec837508b290b1a8c)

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

### 2. Start the Web App
```bash
npm --prefix app install && npm run dev
```
Open **http://localhost:3001** (landing page) or **http://localhost:3001/app** (live wallet).

### Optional Environment Variables (`app/.env.local`)
To run your own Testnet instance locally, run `npm run contract:deploy:testnet` (which deploys `rabaz-core`, funds Testnet accounts via Friendbot, and writes `app/.env.local`), then add:
* `RABAZ_ADMIN_SECRET` & `RABAZ_AGENT_SECRET` — Testnet signing keys for pure `@stellar/stellar-sdk` RPC submission.
* `PAYSTACK_SECRET_KEY` — Paystack Test (`sk_test_...`) or Live secret key to enable real Nigerian bank NUBAN verification & NIP transfers.
* `RABAZ_SESSION_SECRET` — Random secret for signing `HttpOnly` session cookies.

---

## Honest Status (Testnet vs. Production)
* **100% Live & Verified:** Protocol 30 Soroban contract on Stellar Testnet, real SAC token transfers for atomic splits, escrow lock/release/refund, on-chain SpendGuard + kill-switch, per-user Friendbot-funded Stellar wallets, live CoinGecko FX rates, live Horizon incoming deposits, and live Paystack NUBAN/Transfer API integration.
* **Testnet Scope:** All on-chain transfers use free Stellar Testnet XLM. Paystack Live Mode third-party bank payouts require a CAC-registered Paystack business account; Paystack Test Mode (`sk_test_...`) allows full Transfer API verification without real fiat movement.
