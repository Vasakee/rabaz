# rabaz (`rabaz.xyz`)

**Say it. Split it. Settle in 5 seconds.**

Voice-to-Pay, Atomic Multi-Split Payments, Conditional Smart Escrow, and On-Chain AI Agent SpendGuard Rails—built natively on **Stellar Protocol 30 ("Bell")** for **Stellar Hacks: Full Orbit (2026)**.

---

## Why rabaz?
Everyday payments, freelancing, and AI agent commerce still break down in three places:
1. **Static transfers have no trust:** Paying a freelancer or supplier blindly means hoping they deliver.
2. **Manual splitting is painful:** Revenue shares, collaborator cuts, and tax/savings allocations require tedious manual transfers.
3. **AI agents need real on-chain guardrails:** Backend "pilot limits" aren't verifiable—spending caps, allowlists, and kill-switches belong on-chain.

**rabaz** combines four capabilities in one consumer-first product:
* **Voice-to-Pay Studio:** Speak natural payment commands in USD or Naira (via browser Web Speech API + voice readback + text/sample fallback), review a *"Know Before You Pay"* quote & split card, and settle on Stellar in 5 seconds.
* **Atomic Multi-Split Payments (`execute_split_payment`):** Distribute a single payment across multiple recipients (e.g., 80% collaborator + 20% savings vault) in one atomic Soroban transaction.
* **Conditional Smart Escrow (`create_escrow`, `release_escrow`, `refund_escrow`):** Lock real SAC tokens in Soroban until delivery is approved (with automatic split on release, or deadline refund).
* **On-Chain AI Agent SpendGuard + HTTP `402` MPP (`POST /api/agent/pay`):** Cryptographically enforces per-tx caps, rolling 24-hour daily limits, recipient allowlists, and a voice-controlled kill-switch (`set_agent_frozen`).

## Live Stellar Testnet Verification (Protocol 30 "Bell")
* **Contract ID:** [`CCTE2A4WM7RDUDQQ6WPMHQEX36ULVXUJLQWFZPUXBWNSDVTW5HXJXPOR`](https://stellar.expert/explorer/testnet/contract/CCTE2A4WM7RDUDQQ6WPMHQEX36ULVXUJLQWFZPUXBWNSDVTW5HXJXPOR)
* **WASM Hash:** `1afce11fbfde10206fa57b2170b5106906d75b21f8542f4cc2428648043de362`
* **Deploy Tx:** [`638585c72749d49b9ef7ed37599831ca0d0a6fea1fd23e99d80ece98bccdf2e0`](https://stellar.expert/explorer/testnet/tx/638585c72749d49b9ef7ed37599831ca0d0a6fea1fd23e99d80ece98bccdf2e0)
* **Initialize Tx:** [`a5ffd3ac77a7a57e468e6287c6cbb2b8d1b945619f4d00998dd2dc261ce0a758`](https://stellar.expert/explorer/testnet/tx/a5ffd3ac77a7a57e468e6287c6cbb2b8d1b945619f4d00998dd2dc261ce0a758)
* **SpendGuard Policy Tx:** [`92e7b30d044ebb85ddca74078de0c7f83fff7d725ae15125ccde635fc1825107`](https://stellar.expert/explorer/testnet/tx/92e7b30d044ebb85ddca74078de0c7f83fff7d725ae15125ccde635fc1825107)
* **Live Atomic Multi-Split Tx (80% / 20% in 5.2s):** [`d96d9d60a11c8ab9a6ebc649d954b8ed1ecb782d8f7bcb1ec837508b290b1a8c`](https://stellar.expert/explorer/testnet/tx/d96d9d60a11c8ab9a6ebc649d954b8ed1ecb782d8f7bcb1ec837508b290b1a8c)

## How to Run

### Prerequisites
* Node.js `>= 22.12`
* Rust + `wasm32v1-none` target
* Stellar CLI `30.0.1`

### 1. Run Protocol 30 Soroban Contract Unit Tests
```bash
npm run contract:test
```

### 2. Deploy `rabaz-core` to Stellar Testnet (Optional)
```bash
npm run contract:deploy:testnet
```
This builds the WASM, funds Testnet identities via Friendbot, deploys & initializes `rabaz-core`, configures the on-chain AI Agent SpendGuard policy, and writes `app/.env.local`.

### 3. Start the Web App (One Command)
```bash
npm --prefix app install && npm run dev
```
Open **http://localhost:3001** to test Voice-to-Pay, Atomic Splits, Smart Escrow, Auto-Split Invoices, HTTP `402` AI Agent SpendGuard, and Proof-of-Payment receipts.

## Honest Status
* **Built & Verified On-Chain (`contracts/rabaz-core`):** Real Soroban SAC token transfers (`token::Client`) for atomic splits, escrow lock/release/refund, and on-chain SpendGuard enforcement—100% covered by unit tests with real `StellarAssetClient` balances.
* **Preview / Fallback:** If `app/.env.local` is not configured with a deployed `RABAZ_CONTRACT_ID`, the UI runs transparently in `local-preview` mode with illustrative USD/NGN/XLM FX rates so judges can test every flow immediately.
