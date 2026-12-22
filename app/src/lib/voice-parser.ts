import { NIGERIAN_BANKS } from "./banks";
import type { Contact, ParsedVoiceIntent, SplitAllocation } from "./types";

// Illustrative live FX rates for transparent display (1 USD ≈ ₦1,550; 1 XLM ≈ $0.25)
export const NGN_PER_USD = 1_550;
export const USD_PER_XLM = 0.25;

export function usdToStroops(usd: number): number {
  const xlm = usd / USD_PER_XLM;
  return Math.max(10_000, Math.round(xlm * 10_000_000));
}

export function stroopsToUsd(stroops: number): number {
  return (stroops / 10_000_000) * USD_PER_XLM;
}

function spellDigits(value: string): string {
  return value.split("").join(" ");
}

function findContactByText(text: string, contacts: Contact[]): Contact | null {
  const lower = text.toLowerCase();
  for (const c of contacts) {
    if (
      lower.includes(c.name.toLowerCase()) ||
      lower.includes(c.id.toLowerCase()) ||
      lower.includes(c.handle.toLowerCase())
    ) {
      return c;
    }
  }
  return null;
}

/**
 * Deterministic Voice-to-Pay intent parser.
 * Parses natural spoken commands like:
 * - "Send 25 dollars to Tunde, split 20 percent to savings"
 * - "Pay 15000 naira to Maya"
 * - "Escrow 120 dollars for Maya for landing page design"
 * - "Freeze my AI agent" / "Unfreeze my AI agent"
 */
export function parseVoiceCommand(
  rawText: string,
  contacts: Contact[]
): ParsedVoiceIntent {
  const text = rawText.trim();
  const lower = text.toLowerCase();

  // 1. Kill-switch voice commands
  if (
    /\b(freeze|pause|stop|lock)\b/.test(lower) &&
    /\b(agent|bot|ai|spending)\b/.test(lower)
  ) {
    return {
      kind: "toggle_freeze",
      rawText: text,
      frozen: true,
      summarySpeech:
        "Ready to activate the on-chain kill-switch and freeze your AI agent immediately.",
    };
  }
  if (
    /\b(unfreeze|resume|unlock|enable)\b/.test(lower) &&
    /\b(agent|bot|ai|spending)\b/.test(lower)
  ) {
    return {
      kind: "toggle_freeze",
      rawText: text,
      frozen: false,
      summarySpeech:
        "Ready to unfreeze your AI agent and restore its on-chain SpendGuard allowance.",
    };
  }

  // Extract amount + EXPLICIT currency (never guess currency when moving money!)
  const ngnMatch =
    lower.match(/(?:₦|ngn|naira)\s*([\d,]+(?:\.\d+)?)/i) ||
    lower.match(/([\d,]+(?:\.\d+)?)\s*(?:naira|ngn|kobo)/i);
  const usdMatch =
    lower.match(/(?:\$|usd|usdc)\s*([\d,]+(?:\.\d+)?)/i) ||
    lower.match(/([\d,]+(?:\.\d+)?)\s*(?:dollars?|usd|usdc|bucks?)/i);

  let amountUsd = 0;
  let originalAmount = 0;
  let currencyLabel: "USD" | "NGN" = "USD";

  if (ngnMatch) {
    originalAmount = parseFloat(ngnMatch[1].replace(/,/g, ""));
    amountUsd = Math.max(0.5, Number((originalAmount / NGN_PER_USD).toFixed(2)));
    currencyLabel = "NGN";
  } else if (usdMatch) {
    originalAmount = parseFloat(usdMatch[1].replace(/,/g, ""));
    amountUsd = Math.max(0.5, Number(originalAmount.toFixed(2)));
    currencyLabel = "USD";
  } else {
    const bareNumber = lower.match(/\b(\d+(?:\.\d+)?)\b/);
    return {
      kind: "unknown",
      rawText: text,
      suggestion: bareNumber
        ? `Please specify the currency for "${bareNumber[1]}" (e.g., "${bareNumber[1]} naira" or "$${bareNumber[1]} USD") so rabaz never guesses the wrong currency.`
        : 'Please include an amount and currency—for example: "Send 2000 naira to OPay 9046824242" or "Send $25 to Tunde, split 20% to savings".',
    };
  }

  if (!amountUsd || Number.isNaN(amountUsd)) {
    return {
      kind: "unknown",
      rawText: text,
      suggestion:
        'Please include a valid amount and currency—for example: "Send 2000 naira to OPay 9046824242" or "Send $25 to Tunde".',
    };
  }

  const savingsContact =
    contacts.find((c) => c.id === "savings") || contacts[contacts.length - 1];
  const nonSavingsContacts = contacts.filter((c) => c.id !== "savings");

  // Detect recipient
  const primaryContact =
    findContactByText(
      lower.replace(/savings?/g, ""),
      nonSavingsContacts
    ) || nonSavingsContacts[0];

  // Detect optional split % (e.g. "split 20% to savings" or "20 percent to Maya")
  const splitMatch = lower.match(/(\d{1,2})\s*(?:%|percent)/);
  const splitPct = splitMatch ? Math.min(90, Math.max(5, parseInt(splitMatch[1], 10))) : 0;
  const splitBps = splitPct * 100;

  // 1a. Scheduled Payment Intent (e.g. "Schedule $20 to Tunde in 15 seconds" / "tomorrow at 9am" / "on Dec 25")
  const isScheduleIntent =
    /\b(schedule|remind|tomorrow|later|every\s+(day|week|month)|in\s+\d+\s*(sec|second|min|minute|hour|day)|on\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}\/\d{1,2}))\b/i.test(
      lower
    );

  if (isScheduleIntent) {
    const nowSec = Math.floor(Date.now() / 1000);
    let scheduledAt = nowSec + 15; // default fast demo if time not specified
    let scheduledLabel = "in 15 seconds";

    const inRelMatch = lower.match(
      /in\s+(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hour|hours|d|day|days)\b/
    );
    const timeMatch = lower.match(/at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);

    if (inRelMatch) {
      const val = parseInt(inRelMatch[1], 10);
      const unit = inRelMatch[2];
      const mult = unit.startsWith("d")
        ? 86400
        : unit.startsWith("h")
          ? 3600
          : unit.startsWith("m")
            ? 60
            : 1;
      scheduledAt = nowSec + Math.max(5, val * mult);
      scheduledLabel = `in ${val} ${unit}`;
    } else if (lower.includes("tomorrow")) {
      const d = new Date(Date.now() + 86400 * 1000);
      if (timeMatch) {
        let hr = parseInt(timeMatch[1], 10);
        const min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
        if (timeMatch[3] === "pm" && hr < 12) hr += 12;
        if (timeMatch[3] === "am" && hr === 12) hr = 0;
        d.setHours(hr, min, 0, 0);
      } else {
        d.setHours(9, 0, 0, 0);
      }
      scheduledAt = Math.floor(d.getTime() / 1000);
      scheduledLabel = d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    } else {
      const monthMatch = lower.match(
        /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/
      );
      if (monthMatch) {
        const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
        const mIdx = months.indexOf(monthMatch[1].slice(0, 3));
        const day = parseInt(monthMatch[2], 10);
        const d = new Date();
        d.setMonth(mIdx, day);
        if (timeMatch) {
          let hr = parseInt(timeMatch[1], 10);
          const min = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
          if (timeMatch[3] === "pm" && hr < 12) hr += 12;
          if (timeMatch[3] === "am" && hr === 12) hr = 0;
          d.setHours(hr, min, 0, 0);
        } else {
          d.setHours(9, 0, 0, 0);
        }
        scheduledAt = Math.floor(d.getTime() / 1000);
        scheduledLabel = d.toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
      }
    }

    const cadence: "once" | "daily" | "weekly" | "monthly" = lower.includes("every day")
      ? "daily"
      : lower.includes("every week")
        ? "weekly"
        : lower.includes("every month")
          ? "monthly"
          : "once";

    const nubanMatch = text.match(/\b(\d{10})\b/);
    const matchedBank = NIGERIAN_BANKS.find(
      (b) =>
        lower.includes(b.shortName.toLowerCase()) ||
        lower.includes(b.name.toLowerCase())
    );
    const stellarAddrMatch = text.match(/\b(G[A-Z2-7]{55})\b/);
    const amountNgn =
      currencyLabel === "NGN"
        ? Math.round(originalAmount)
        : Math.round(amountUsd * NGN_PER_USD);

    if (nubanMatch && matchedBank) {
      return {
        kind: "schedule_payment",
        rawText: text,
        destinationType: "bank",
        recipientName: `${matchedBank.shortName} · ${nubanMatch[1]}`,
        bankCode: matchedBank.code,
        bankName: matchedBank.shortName,
        accountNumber: nubanMatch[1],
        amountUsd: Number((amountNgn / NGN_PER_USD).toFixed(2)),
        amountNgn,
        scheduledAt,
        scheduledLabel,
        cadence,
        requireApproval: true,
        summarySpeech: `Scheduled ${amountNgn.toLocaleString()} naira to ${matchedBank.shortName} account ${spellDigits(nubanMatch[1])} ${scheduledLabel}. I will ask for your permission before sending.`,
      };
    }

    const targetAddr = stellarAddrMatch ? stellarAddrMatch[1] : primaryContact.address;
    const targetName = stellarAddrMatch
      ? `${stellarAddrMatch[1].slice(0, 6)}…${stellarAddrMatch[1].slice(-4)}`
      : primaryContact.name;

    return {
      kind: "schedule_payment",
      rawText: text,
      destinationType: "wallet",
      recipientName: targetName,
      walletAddress: targetAddr,
      amountUsd,
      amountNgn,
      scheduledAt,
      scheduledLabel,
      cadence,
      requireApproval: true,
      summarySpeech: `Scheduled ${amountUsd} dollars to ${stellarAddrMatch ? `wallet ending in ${spellDigits(stellarAddrMatch[1].slice(-4))}` : targetName} ${scheduledLabel}. I will ask for your permission when the time arrives.`,
    };
  }

  // 1b. Direct Stellar wallet transfer intent (G... 56-char public key)
  const stellarAddrMatch = text.match(/\b(G[A-Z2-7]{55})\b/);
  if (stellarAddrMatch) {
    const walletAddress = stellarAddrMatch[1];
    return {
      kind: "wallet_transfer",
      rawText: text,
      amountUsd,
      walletAddress,
      savingsSplitPct: Math.min(50, splitPct),
      summarySpeech: `Ready to send ${amountUsd} dollars to Stellar wallet ending in ${spellDigits(walletAddress.slice(-4))}. Tap confirm to settle on Stellar.`,
    };
  }

  // 1c. Nigerian Bank transfer intent (e.g. "Send 15000 naira to OPay 8031234568" or "Send 2000 to OPay 9046824242")
  const nubanMatch = text.match(/\b(\d{10})\b/);
  const matchedBank = NIGERIAN_BANKS.find(
    (b) =>
      lower.includes(b.shortName.toLowerCase()) ||
      lower.includes(b.name.toLowerCase())
  );
  if (nubanMatch && matchedBank) {
    const accountNumber = nubanMatch[1];
    const amountNgn =
      currencyLabel === "NGN"
        ? Math.round(originalAmount)
        : Math.round(amountUsd * NGN_PER_USD);
    return {
      kind: "bank_transfer",
      rawText: text,
      amountNgn,
      amountUsd: Number((amountNgn / NGN_PER_USD).toFixed(2)),
      bankCode: matchedBank.code,
      bankName: matchedBank.shortName,
      accountNumber,
      savingsSplitPct: Math.min(50, splitPct),
      summarySpeech: `Ready to send ${amountNgn.toLocaleString()} naira to ${matchedBank.shortName} account ${spellDigits(accountNumber)}. Tap confirm to settle on Stellar and dispatch bank transfer.`,
    };
  }

  let splitTarget: Contact | null = null;
  if (splitPct > 0) {
    if (lower.includes("saving") || lower.includes("vault") || lower.includes("tax")) {
      splitTarget = savingsContact;
    } else {
      splitTarget =
        contacts.find(
          (c) =>
            c.id !== primaryContact.id && lower.includes(c.name.toLowerCase())
        ) || savingsContact;
    }
  }

  // 2. Escrow intent
  if (/\b(escrow|lock|milestone|hold|invoice)\b/.test(lower)) {
    const forMatch = text.match(/\bfor\s+(?:[A-Za-z]+\s+)?for\s+(.+)$/i) ||
      text.match(/\bfor\s+([^,]+)$/i);
    const title =
      forMatch && !forMatch[1].toLowerCase().includes(primaryContact.name.toLowerCase())
        ? forMatch[1].trim()
        : `Milestone deliverable for ${primaryContact.name}`;

    const moneyPhrase =
      currencyLabel === "NGN"
        ? `${originalAmount.toLocaleString()} naira (about ${amountUsd} dollars)`
        : `${amountUsd} dollars`;

    return {
      kind: "create_escrow",
      rawText: text,
      amountUsd,
      currencyLabel,
      originalAmount,
      recipientId: primaryContact.id,
      recipientName: primaryContact.name,
      splitRecipientId: splitTarget?.id,
      splitRecipientName: splitTarget?.name,
      splitBps,
      title,
      deadlineHours: 48,
      summarySpeech: `Ready to lock ${moneyPhrase} in Soroban escrow for ${primaryContact.name}${
        splitTarget ? ` with ${splitPct} percent auto-routed to ${splitTarget.name} on release` : ""
      }. Tap confirm to lock on Stellar.`,
    };
  }

  // 3. Atomic Multi-Split or Direct Payment
  const splits: SplitAllocation[] = [];
  if (splitPct > 0 && splitTarget) {
    splits.push({
      recipientId: primaryContact.id,
      recipientName: primaryContact.name,
      address: primaryContact.address,
      bps: 10_000 - splitBps,
    });
    splits.push({
      recipientId: splitTarget.id,
      recipientName: splitTarget.name,
      address: splitTarget.address,
      bps: splitBps,
    });
  } else {
    splits.push({
      recipientId: primaryContact.id,
      recipientName: primaryContact.name,
      address: primaryContact.address,
      bps: 10_000,
    });
  }

  const moneyPhrase =
    currencyLabel === "NGN"
      ? `${originalAmount.toLocaleString()} naira (about ${amountUsd} dollars)`
      : `${amountUsd} dollars`;

  const splitSpeech =
    splits.length > 1
      ? `${splits[0].bps / 100} percent to ${splits[0].recipientName} and ${splits[1].bps / 100} percent to ${splits[1].recipientName}`
      : `to ${splits[0].recipientName}`;

  return {
    kind: "split_payment",
    rawText: text,
    amountUsd,
    currencyLabel,
    originalAmount,
    splits,
    memo: `Voice Pay: ${text.slice(0, 60)}`,
    summarySpeech: `Ready to send ${moneyPhrase} — ${splitSpeech}. Tap confirm to settle atomically on Stellar in 5 seconds.`,
  };
}
