export interface LiveRates {
  xlmUsd: number;
  ngnPerUsd: number;
  kesPerUsd: number;
  ghsPerUsd: number;
  zarPerUsd: number;
  updatedAt: number;
  source: string;
}

let cachedRates: LiveRates | null = null;
const CACHE_TTL_MS = 60_000;

/**
 * Fetches live XLM/USD and multi-country African FX rates (NGN, KES, GHS, ZAR)
 * from CoinGecko + ExchangeRate-API (cached 60s).
 */
export async function getLiveRates(): Promise<LiveRates> {
  if (cachedRates && Date.now() - cachedRates.updatedAt < CACHE_TTL_MS) {
    return cachedRates;
  }

  let xlmUsd = 0;
  let ngnPerUsd = 0;
  let kesPerUsd = 0;
  let ghsPerUsd = 0;
  let zarPerUsd = 0;
  const sources: string[] = [];

  const [cgResult, erResult] = await Promise.allSettled([
    fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd,ngn,zar",
      { cache: "no-store", signal: AbortSignal.timeout(4500) }
    ),
    fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    }),
  ]);

  if (cgResult.status === "fulfilled" && cgResult.value.ok) {
    try {
      const cg = (await cgResult.value.json()) as {
        stellar?: { usd?: number; ngn?: number; zar?: number };
      };
      if (cg.stellar?.usd && cg.stellar.usd > 0) {
        xlmUsd = cg.stellar.usd;
        sources.push("CoinGecko");
      }
      if (cg.stellar?.usd && cg.stellar?.ngn && cg.stellar.usd > 0) {
        ngnPerUsd = Math.round(cg.stellar.ngn / cg.stellar.usd);
      }
      if (cg.stellar?.usd && cg.stellar?.zar && cg.stellar.usd > 0) {
        zarPerUsd = Number((cg.stellar.zar / cg.stellar.usd).toFixed(2));
      }
    } catch {
      // ignore parse fallback
    }
  }

  if (erResult.status === "fulfilled" && erResult.value.ok) {
    try {
      const er = (await erResult.value.json()) as {
        rates?: { NGN?: number; KES?: number; GHS?: number; ZAR?: number };
      };
      if (er.rates) {
        if (!ngnPerUsd && er.rates.NGN) ngnPerUsd = Math.round(er.rates.NGN);
        if (er.rates.KES) kesPerUsd = Number(er.rates.KES.toFixed(2));
        if (er.rates.GHS) ghsPerUsd = Number(er.rates.GHS.toFixed(2));
        if (!zarPerUsd && er.rates.ZAR) zarPerUsd = Number(er.rates.ZAR.toFixed(2));
        sources.push("ExchangeRate-API");
      }
    } catch {
      // ignore parse fallback
    }
  }

  if (!xlmUsd && cachedRates) xlmUsd = cachedRates.xlmUsd;
  if (!ngnPerUsd && cachedRates) ngnPerUsd = cachedRates.ngnPerUsd;
  if (!kesPerUsd && cachedRates) kesPerUsd = cachedRates.kesPerUsd;
  if (!ghsPerUsd && cachedRates) ghsPerUsd = cachedRates.ghsPerUsd;
  if (!zarPerUsd && cachedRates) zarPerUsd = cachedRates.zarPerUsd;

  if (!xlmUsd) xlmUsd = 0.25;
  if (!ngnPerUsd) ngnPerUsd = 1550;
  if (!kesPerUsd) kesPerUsd = 129;
  if (!ghsPerUsd) ghsPerUsd = 15.2;
  if (!zarPerUsd) zarPerUsd = 18.1;

  cachedRates = {
    xlmUsd: Number(xlmUsd.toFixed(4)),
    ngnPerUsd,
    kesPerUsd,
    ghsPerUsd,
    zarPerUsd,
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
