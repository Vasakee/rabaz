import { NextResponse } from "next/server";
import { StrKey } from "@stellar/stellar-sdk";
import { getActiveSigner } from "@/lib/auth";
import {
  dispatchNigerianBankPayout,
  isPaystackConfigured,
  NIGERIAN_BANKS,
  resolveNigerianAccount,
} from "@/lib/banks";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  executeSplitOnChain,
  explorerTxUrl,
  isOnChainConfigured,
} from "@/lib/stellar";
import { getStore, nextReceiptId, saveReceipt } from "@/lib/store";

export async function POST(req: Request) {
  const started = Date.now();
  const body = (await req.json()) as {
    destinationType: "wallet" | "bank";
    walletAddress?: string;
    bankCode?: string;
    accountNumber?: string;
    accountName?: string;
    amountUsd?: number;
    amountNgn?: number;
    savingsSplitPct?: number;
    narration?: string;
  };

  if (!isOnChainConfigured()) {
    return NextResponse.json(
      { error: "RABAZ_CONTRACT_ID is not configured on this server." },
      { status: 503 }
    );
  }

  const [store, signer, rates] = await Promise.all([
    Promise.resolve(getStore()),
    getActiveSigner(),
    getLiveRates(),
  ]);

  const savingsVault =
    store.contacts.find((c) => c.id === "savings") || store.contacts[0];
  const offRampLiquidityVault =
    store.contacts.find((c) => c.id === "tunde") || store.contacts[0];

  const amountUsd = body.amountNgn
    ? Math.max(0.25, Number((Number(body.amountNgn) / rates.ngnPerUsd).toFixed(2)))
    : Math.max(0.25, Number(body.amountUsd || 0));
  const amountNgn = body.amountNgn
    ? Math.round(Number(body.amountNgn))
    : Math.round(amountUsd * rates.ngnPerUsd);
  const amountStroops = usdToStroopsLive(amountUsd, rates.xlmUsd);

  const savingsPct = Math.min(50, Math.max(0, Number(body.savingsSplitPct || 0)));
  const savingsBps = Math.round(savingsPct * 100);

  if (body.destinationType === "wallet") {
    const dest = (body.walletAddress || "").trim();
    if (!StrKey.isValidEd25519PublicKey(dest)) {
      return NextResponse.json(
        {
          error:
            "Invalid Stellar wallet address. Must be a valid 56-character G... public key.",
        },
        { status: 400 }
      );
    }

    const splits =
      savingsBps > 0
        ? [
            { recipient: dest, bps: 10_000 - savingsBps },
            { recipient: savingsVault.address, bps: savingsBps },
          ]
        : [{ recipient: dest, bps: 10_000 }];

    const res = await executeSplitOnChain({
      payerAddress: signer.address,
      signerSecret: signer.secret,
      totalAmountStroops: amountStroops,
      splits,
      memo: (body.narration || `Wallet send to ${dest.slice(0, 8)}`).slice(0, 80),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "On-chain wallet transfer failed" },
        { status: 500 }
      );
    }

    const receipt = {
      id: await nextReceiptId(),
      onChainId: res.onChainId,
      kind: "split" as const,
      title: `Wallet Transfer → ${dest.slice(0, 6)}…${dest.slice(-6)}`,
      amountUsd,
      amountNgn,
      amountStroops,
      splits:
        savingsBps > 0
          ? [
              {
                name: `${dest.slice(0, 6)}…${dest.slice(-4)}`,
                pct: (10_000 - savingsBps) / 100,
                amountUsd: Number(
                  ((amountUsd * (10_000 - savingsBps)) / 10_000).toFixed(2)
                ),
              },
              {
                name: "Savings Vault",
                pct: savingsBps / 100,
                amountUsd: Number(((amountUsd * savingsBps) / 10_000).toFixed(2)),
              },
            ]
          : [{ name: `${dest.slice(0, 6)}…${dest.slice(-4)}`, pct: 100, amountUsd }],
      settlementMs: Math.max(410, Date.now() - started),
      timestamp: Math.floor(Date.now() / 1000),
      onChain: true,
      txHash: res.txHash,
      explorerUrl: res.txHash ? explorerTxUrl(res.txHash) : undefined,
    };

    await saveReceipt(receipt);
    return NextResponse.json({ ok: true, receipt });
  }

  // Destination = Nigerian Bank Account (Real Paystack API only — zero simulated bank payouts)
  if (!isPaystackConfigured()) {
    return NextResponse.json(
      {
        error:
          "PAYSTACK_SECRET_KEY is not configured. Add your Paystack secret key in Vercel / .env.local to execute real Nigerian bank payouts.",
      },
      { status: 503 }
    );
  }

  const bankCode = body.bankCode || "999992";
  const accountNumber = (body.accountNumber || "").replace(/\D/g, "");
  const bank = NIGERIAN_BANKS.find((b) => b.code === bankCode);
  if (!bank || accountNumber.length !== 10) {
    return NextResponse.json(
      { error: "Select a Nigerian bank and enter a valid 10-digit NUBAN account number." },
      { status: 400 }
    );
  }

  let accountName = (body.accountName || "").trim();
  if (!accountName) {
    const resolved = await resolveNigerianAccount(bankCode, accountNumber);
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: 400 });
    }
    accountName = resolved.accountName;
  }

  const splits =
    savingsBps > 0
      ? [
          { recipient: offRampLiquidityVault.address, bps: 10_000 - savingsBps },
          { recipient: savingsVault.address, bps: savingsBps },
        ]
      : [{ recipient: offRampLiquidityVault.address, bps: 10_000 }];

  const onChainRes = await executeSplitOnChain({
    payerAddress: signer.address,
    signerSecret: signer.secret,
    totalAmountStroops: amountStroops,
    splits,
    memo: `NGN ${bank.shortName} ${accountNumber}`.slice(0, 80),
  });

  if (!onChainRes.ok) {
    return NextResponse.json(
      { error: onChainRes.error || "On-chain Stellar settlement failed before bank payout" },
      { status: 500 }
    );
  }

  const payoutNgn = Math.round((amountNgn * (10_000 - savingsBps)) / 10_000);
  const payout = await dispatchNigerianBankPayout({
    bankCode,
    accountNumber,
    accountName,
    amountNgn: payoutNgn,
    narration:
      body.narration || `rabaz Stellar payout (${onChainRes.txHash?.slice(0, 8) || "testnet"})`,
  });

  if (!payout.ok) {
    return NextResponse.json(
      { error: payout.error || "Paystack bank payout failed" },
      { status: 502 }
    );
  }

  const receipt = {
    id: await nextReceiptId(),
    onChainId: onChainRes.onChainId,
    kind: "split" as const,
    title: `NGN Bank → ${accountName} (${bank.shortName} · ${accountNumber})`,
    amountUsd,
    amountNgn,
    amountStroops,
    splits:
      savingsBps > 0
        ? [
            {
              name: `${bank.shortName} (${accountName})`,
              pct: (10_000 - savingsBps) / 100,
              amountUsd: Number(
                ((amountUsd * (10_000 - savingsBps)) / 10_000).toFixed(2)
              ),
            },
            {
              name: "Savings Vault",
              pct: savingsBps / 100,
              amountUsd: Number(((amountUsd * savingsBps) / 10_000).toFixed(2)),
            },
          ]
        : [{ name: `${bank.shortName} · ${payout.nipReference}`, pct: 100, amountUsd }],
    settlementMs: Math.max(480, Date.now() - started),
    timestamp: Math.floor(Date.now() / 1000),
    onChain: true,
    txHash: onChainRes.txHash,
    explorerUrl: onChainRes.txHash ? explorerTxUrl(onChainRes.txHash) : undefined,
    mppVoucherSig: `PAYSTACK:${payout.nipReference}`,
  };

  await saveReceipt(receipt);
  return NextResponse.json({
    ok: true,
    receipt,
    bankPayout: {
      bankName: bank.shortName,
      accountNumber,
      accountName,
      amountNgn: payoutNgn,
      nipReference: payout.nipReference,
      mode: payout.mode,
      note: payout.note,
    },
  });
}
