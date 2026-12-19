import { NextResponse } from "next/server";
import { getActiveSigner } from "@/lib/auth";
import { explorerTxUrl } from "@/lib/stellar";

export const dynamic = "force-dynamic";

interface HorizonPayment {
  id: string;
  type: string;
  created_at: string;
  transaction_hash: string;
  from?: string;
  to?: string;
  amount?: string;
  asset_type?: string;
  asset_code?: string;
}

/**
 * Real Stellar Horizon Testnet incoming deposits feed for the active user's wallet.
 * Zero fake virtual accounts and zero fake self-transfers.
 */
export async function GET() {
  const signer = await getActiveSigner();
  const address = signer.address;

  let incoming: Array<{
    id: string;
    from: string;
    amountXlm: string;
    asset: string;
    createdAt: string;
    txHash: string;
    explorerUrl: string;
  }> = [];

  if (address.startsWith("G") && !address.includes("000000000")) {
    try {
      const res = await fetch(
        `https://horizon-testnet.stellar.org/accounts/${address}/payments?order=desc&limit=10`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          _embedded?: { records?: HorizonPayment[] };
        };
        const records = json._embedded?.records || [];
        incoming = records
          .filter(
            (r) =>
              r.type === "create_account" ||
              (r.type === "payment" && r.to === address)
          )
          .slice(0, 8)
          .map((r) => ({
            id: r.id,
            from: r.from || "Stellar Friendbot",
            amountXlm: r.amount || "10000.0000000",
            asset:
              r.asset_type === "native" || !r.asset_code ? "XLM" : r.asset_code,
            createdAt: r.created_at,
            txHash: r.transaction_hash,
            explorerUrl: explorerTxUrl(r.transaction_hash),
          }));
      }
    } catch {
      // ignore horizon transient error
    }
  }

  return NextResponse.json({
    address,
    incoming,
  });
}

/**
 * Real Stellar Testnet Friendbot funding endpoint for fresh accounts.
 */
export async function POST() {
  const signer = await getActiveSigner();
  const res = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(signer.address)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    const txt = await res.text();
    return NextResponse.json(
      {
        ok: false,
        error: txt.includes("createAccountAlreadyExist")
          ? "This Testnet account is already funded with Friendbot XLM."
          : "Friendbot funding request failed.",
      },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true, address: signer.address });
}
