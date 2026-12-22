const CONTRACT_ERROR_MAP: Record<number, string> = {
  1: "This smart contract is already initialized.",
  2: "The payment contract isn't initialized yet. Please contact support.",
  3: "Please enter a valid amount greater than zero.",
  4: "Split percentages must add up to exactly 100%.",
  5: "We couldn't find that escrow on Stellar.",
  6: "This escrow has already been released or refunded.",
  7: "This escrow can only be refunded after its deadline has passed.",
  8: "No AI Agent spending policy is configured yet. Save a policy first.",
  9: "Your AI Agent is paused by the Emergency Kill-Switch. Unfreeze it to continue.",
  10: "Your wallet doesn't have enough Testnet XLM for this payment (or this recipient isn't on your allowlist). Go to Receive to fund 10,000 Testnet XLM.",
  11: "This payment exceeds your AI Agent's per-transaction spending cap.",
  12: "This payment would exceed your AI Agent's 24-hour daily spending limit.",
  13: "You don't have permission to modify this contract or policy.",
  14: "We couldn't find that receipt on Stellar.",
  15: "We couldn't find that milestone contract on Stellar.",
  16: "Milestone percentages must each be above 0% and add up to exactly 100%.",
  17: "This milestone has already been paid or refunded.",
};

/**
 * Converts raw Soroban, Stellar RPC, Paystack, or network errors into
 * clear, plain-English messages that any user can understand and act on.
 */
export function friendlyError(input: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw =
    input instanceof Error
      ? input.message
      : typeof input === "string"
        ? input
        : String(input || "");

  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  // 1. Soroban HostError: Error(Contract, #N)
  const contractCodeMatch = trimmed.match(/Error\(Contract,\s*#(\d+)\)/i);
  if (contractCodeMatch) {
    const code = Number(contractCodeMatch[1]);
    if (CONTRACT_ERROR_MAP[code]) {
      return CONTRACT_ERROR_MAP[code];
    }
  }

  const lower = trimmed.toLowerCase();

  // 2. Common Stellar / Soroban RPC errors
  if (lower.includes("account not found") || lower.includes("not found on network")) {
    return "This Stellar wallet isn't funded on Testnet yet. Open the Receive tab and tap 'Fund 10,000 Testnet XLM'.";
  }
  if (lower.includes("tx_insufficient_balance") || lower.includes("insufficient balance")) {
    return "Not enough Testnet XLM in your wallet for this transfer. Open Receive to top up 10,000 Testnet XLM.";
  }
  if (lower.includes("tx_bad_seq") || lower.includes("bad sequence")) {
    return "Your previous transaction is still confirming on Stellar. Please wait 3 seconds and try again.";
  }
  if (lower.includes("tx_expired") || lower.includes("timeout")) {
    return "The Stellar network took too long to respond. Please try again.";
  }
  if (lower.includes("not_found") && lower.includes("transaction")) {
    return "Your transaction was submitted to Stellar and is still confirming. Check the Receipts tab in a few seconds.";
  }
  if (lower.includes("invalid ed25519") || lower.includes("invalid public key") || lower.includes("strkey")) {
    return "That doesn't look like a valid Stellar wallet address. It should start with 'G' and be 56 characters long.";
  }
  if (lower.includes("missing auth") || lower.includes("invalid signature") || lower.includes("unauthorized")) {
    return "Authorization failed for this wallet. Please sign in again or switch back to the account that created this item.";
  }
  if (lower.includes("soroban rpc rejected") || lower.includes("simulation failed") || lower.includes("hosterror")) {
    return "Stellar could not complete this transaction. Please check your wallet balance, recipient address, and spending limits.";
  }

  // 3. Network / Connectivity errors
  if (
    lower.includes("fetch failed") ||
    lower.includes("networkerror") ||
    lower.includes("failed to fetch") ||
    lower.includes("econnrefused") ||
    lower.includes("enotfound")
  ) {
    return "Couldn't connect right now. Please check your internet connection and try again.";
  }

  // 4. Paystack / Bank errors
  if (lower.includes("could not resolve account name") || lower.includes("cannot resolve account")) {
    return "We couldn't verify that bank account number. Double-check the bank name and all 10 digits.";
  }
  if (lower.includes("daily limit of 3 live bank resolves")) {
    return "Paystack test mode only allows 3 live bank lookups per day. Switch to Test Bank (001) or use a live Paystack key.";
  }

  // 5. Database / Server config errors
  if (lower.includes("rabaz_contract_id") || lower.includes("not configured")) {
    return "The Stellar contract isn't configured on this server yet.";
  }
  if (lower.includes("duplicate key") || lower.includes("unique constraint")) {
    return "That record already exists. Try refreshing the page.";
  }
  if (lower.includes("json") && (lower.includes("unexpected token") || lower.includes("syntaxerror"))) {
    return "Received an unexpected response from the server. Please try again.";
  }

  // Already a clean human sentence (no stack traces or raw brackets)
  if (trimmed.length <= 220 && !trimmed.includes("HostError") && !trimmed.includes("Error(") && !trimmed.includes("at ")) {
    return trimmed;
  }

  return fallback;
}
