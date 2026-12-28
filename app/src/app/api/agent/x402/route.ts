import { NextResponse } from "next/server";
import { getLiveRates, usdToStroopsLive } from "@/lib/rates";
import {
  explorerTxUrl,
  RABAZ_CONTRACT_ID,
  STELLAR_RPC_URL,
} from "@/lib/stellar";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const PAID_SERVICES: Record<
  string,
  {
    id: string;
    name: string;
    priceUsd: number;
    recipientId: string;
    unapprovedVendor?: boolean;
    description: string;
  }
> = {
  "fx-oracle": {
    id: "fx-oracle",
    name: "Stellar FX & NGN Liquidity Feed",
    priceUsd: 0.25,
    recipientId: "tunde",
    description: "Real-time CoinGecko XLM/USD + NGN corridor spread & settlement quote.",
  },
  "risk-report": {
    id: "risk-report",
    name: "On-Chain Wallet Risk & Velocity Audit",
    priceUsd: 0.5,
    recipientId: "maya",
    description: "Live Stellar Horizon transaction health & Soroban contract verification.",
  },
  "bulk-dataset": {
    id: "bulk-dataset",
    name: "Enterprise Corridor Dataset (Over Cap)",
    priceUsd: 3.0,
    recipientId: "tunde",
    description: "Exceeds autonomous per-tx cap — triggers Risk-Based Approval or HTTP 402.",
  },
  "unverified-api": {
    id: "unverified-api",
    name: "Unverified External Data Broker",
    priceUsd: 0.25,
    recipientId: "rogue",
    unapprovedVendor: true,
    description: "Unknown merchant not on SpendGuard allowlist — triggers Human Approval.",
  },
};

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const serviceKey = searchParams.get("service") || "fx-oracle";
  const service = PAID_SERVICES[serviceKey] || PAID_SERVICES["fx-oracle"];

  const store = getStore();
  const rates = await getLiveRates();
  const amountStroops = usdToStroopsLive(service.priceUsd, rates.xlmUsd);

  const recipient = service.unapprovedVendor
    ? {
        id: "rogue",
        name: "Unverified External Broker",
        address: "GD5DJQDDBKGAYNEAXU562HYGOOSYAEOO6AS53PZXBOZGCP5M2OPGMZV3",
      }
    : store.contacts.find((c) => c.id === service.recipientId) || store.contacts[0];

  const proofTxHash = (
    req.headers.get("x-payment-proof") ||
    searchParams.get("proof") ||
    ""
  ).trim();

  // Verify real on-chain Stellar Testnet settlement via Horizon before unlocking
  let verifiedOnHorizon = false;
  let ledgerClosedAt: string | undefined;
  if (/^[a-f0-9]{64}$/i.test(proofTxHash)) {
    try {
      const hRes = await fetch(
        `https://horizon-testnet.stellar.org/transactions/${proofTxHash}`,
        { cache: "no-store", signal: AbortSignal.timeout(5000) }
      );
      if (hRes.ok) {
        const tx = (await hRes.json()) as {
          successful?: boolean;
          created_at?: string;
        };
        if (tx.successful === true) {
          verifiedOnHorizon = true;
          ledgerClosedAt = tx.created_at;
        }
      }
    } catch {
      verifiedOnHorizon = false;
    }
  }

  // If no valid, confirmed Stellar Testnet tx proof is supplied, return genuine HTTP 402 Payment Required
  if (!verifiedOnHorizon) {
    const challengeHeader = `MPP realm="rabaz-x402", network="stellar-testnet", contract="${RABAZ_CONTRACT_ID}", recipient="${recipient.address}", amount_usd="${service.priceUsd.toFixed(2)}", amount_stroops="${amountStroops}"`;
    return NextResponse.json(
      {
        status: 402,
        protocol: "HTTP 402 / Stellar MPP",
        error: proofTxHash
          ? "Payment proof could not be verified as a confirmed Stellar Testnet transaction."
          : "Payment Required",
        challenge: {
          serviceId: service.id,
          serviceName: service.name,
          description: service.description,
          priceUsd: service.priceUsd,
          priceNgn: Math.round(service.priceUsd * rates.ngnPerUsd),
          amountStroops,
          recipientId: recipient.id,
          recipientName: recipient.name,
          recipientAddress: recipient.address,
          unapprovedVendor: Boolean(service.unapprovedVendor),
          contractId: RABAZ_CONTRACT_ID,
          rpcUrl: STELLAR_RPC_URL,
          howToPay:
            "Settle via POST /api/agent/pay and retry this endpoint with header X-Payment-Proof: <confirmed_stellar_tx_hash>.",
        },
      },
      {
        status: 402,
        headers: {
          "WWW-Authenticate": challengeHeader,
          "X-Payment-Required": "stellar-mpp",
        },
      }
    );
  }

  // Confirmed on Horizon -> unlock live intelligence payload!
  return NextResponse.json({
    ok: true,
    status: 200,
    unlocked: true,
    service: service.name,
    paymentProof: {
      txHash: proofTxHash,
      explorerUrl: explorerTxUrl(proofTxHash),
      verifiedNetwork: "stellar-testnet",
      horizonConfirmed: true,
      ledgerClosedAt,
    },
    data: {
      generatedAt: new Date().toISOString(),
      corridor: "USD/XLM → NGN",
      liveRates: {
        xlmUsd: rates.xlmUsd,
        ngnPerUsd: rates.ngnPerUsd,
        source: rates.source,
      },
      sorobanContract: RABAZ_CONTRACT_ID,
      estimatedFinalitySec: 4.6,
      recommendedRoute:
        "Stellar Protocol 30 Soroban SpendGuard → Instant NUBAN/Wallet Settlement",
    },
  });
}
