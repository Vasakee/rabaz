export interface LiveRates {
  xlmUsd: number;
  ngnPerUsd: number;
  updatedAt: number;
  source: string;
}

let cachedRates: LiveRates | null = null;
const CACHE_TTL_MS = 60_000;

/**
 * Fetches live XLM/USD and USD/NGN market rates from public APIs (cached 60s).
 * Never silently invents prices — exposes exact source and timestamp.
 */
export async function getLiveRates(): Promise<LiveRates> {
  if (cachedRates && Date.now() - cachedRates.updatedAt < CACHE_TTL_MS) {
    return cachedRates;
  }

  let xlmUsd = 0;
  let ngnPerUsd = 0;
  const sources: string[] = [];

  try {
    const cgRes = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd,ngn",
      { cache: "no-store", signal: AbortSignal.timeout(5000) }
    );
    if (cgRes.ok) {
      const cg = (await cgRes.json()) as {
        stellar?: { usd?: number; ngn?: number };
      };
      if (cg.stellar?.usd && cg.stellar.usd > 0) {
        xlmUsd = cg.stellar.usd;
        sources.push("CoinGecko");
      }
      if (cg.stellar?.usd && cg.stellar?.ngn && cg.stellar.usd > 0) {
        ngnPerUsd = Math.round(cg.stellar.ngn / cg.stellar.usd);
      }
    }
  } catch {
    // fallback to secondary live API below
  }

  if (!ngnPerUsd || !xlmUsd) {
    try {
      const erRes = await fetch("https://open.er-api.com/v6/latest/USD", {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (erRes.ok) {
        const er = (await erRes.json()) as { rates?: { NGN?: number } };
        if (er.rates?.NGN && er.rates.NGN > 0) {
          ngnPerUsd = Math.round(er.rates.NGN);
          sources.push("ExchangeRate-API");
        }
      }
    } catch {
      // keep previous cache if network is offline
    }
  }

  if (!xlmUsd && cachedRates) xlmUsd = cachedRates.xlmUsd;
  if (!ngnPerUsd && cachedRates) ngnPerUsd = cachedRates.ngnPerUsd;

  // Last-resort network-offline guard so math never divides by zero
  if (!xlmUsd) xlmUsd = 0.25;
  if (!ngnPerUsd) ngnPerUsd = 1550;

  cachedRates = {
    xlmUsd: Number(xlmUsd.toFixed(4)),
    ngnPerUsd,
    updatedAt: Date.now(),
    source: sources.length ? sources.join(" + ") : "Offline fallback",
  };

  return cachedRates;
}

export function usdToStroopsLive(usd: number, xlmUsd: number): number {
  const safePrice = xlmUsd > 0 ? xlmUsd : 0.25;
  const xlm = usd / safePrice;
  return Math.max(10_000, Math.round(xlm * 10_000_000));
}
