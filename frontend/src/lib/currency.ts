// Mirrors common/utils.py: USD_TO_AED_RATE = Decimal("3.6725")
export const USD_TO_AED_RATE = 3.6725;

export type CurrencyDisplayMode = "BOTH" | "USD" | "AED";

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatAmount(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function convertPrice(
  amount: number,
  fromCurrency: string,
  toCurrency: "USD" | "AED"
): number {
  const src = (fromCurrency || "USD").toUpperCase();
  if (src === toCurrency) return roundMoney(amount);
  if (src === "USD" && toCurrency === "AED") {
    return roundMoney(amount * USD_TO_AED_RATE);
  }
  if (src === "AED" && toCurrency === "USD") {
    return roundMoney(amount / USD_TO_AED_RATE);
  }
  return roundMoney(amount);
}

export function toUsdAndAed(
  rawAmount: string | number | null | undefined,
  currency = "USD"
): { usd: number; aed: number } | null {
  if (rawAmount === null || rawAmount === undefined || rawAmount === "") {
    return null;
  }
  const num = typeof rawAmount === "number" ? rawAmount : Number(rawAmount);
  if (Number.isNaN(num)) return null;
  const src = (currency || "USD").toUpperCase();
  if (src === "AED") {
    return {
      aed: roundMoney(num),
      usd: convertPrice(num, "AED", "USD"),
    };
  }
  return {
    usd: roundMoney(num),
    aed: convertPrice(num, "USD", "AED"),
  };
}

export function formatDualPrice(
  rawAmount: string | number | null | undefined,
  currency = "USD",
  mode: CurrencyDisplayMode = "BOTH"
): string {
  const pair = toUsdAndAed(rawAmount, currency);
  if (!pair) return "—";
  if (mode === "USD") return `USD ${formatAmount(pair.usd)}`;
  if (mode === "AED") return `AED ${formatAmount(pair.aed)}`;
  const src = (currency || "USD").toUpperCase();
  if (src === "AED") {
    return `AED ${formatAmount(pair.aed)} (USD ${formatAmount(pair.usd)})`;
  }
  return `USD ${formatAmount(pair.usd)} (AED ${formatAmount(pair.aed)})`;
}

export interface PriceSpreadStats {
  count: number;
  minUsd: number;
  maxUsd: number;
  spreadUsd: number; // Max - Min in USD
  minAed: number;
  maxAed: number;
  spreadAed: number; // Max - Min in AED
}

export function computePriceSpread(
  items: { amount: string | number | null | undefined; currency?: string }[]
): PriceSpreadStats | null {
  const pairs = items
    .map((it) => toUsdAndAed(it.amount, it.currency))
    .filter((p): p is { usd: number; aed: number } => p !== null);

  if (pairs.length === 0) return null;

  const usdVals = pairs.map((p) => p.usd);
  const minUsd = Math.min(...usdVals);
  const maxUsd = Math.max(...usdVals);
  const spreadUsd = roundMoney(maxUsd - minUsd);

  const minAed = convertPrice(minUsd, "USD", "AED");
  const maxAed = convertPrice(maxUsd, "USD", "AED");
  const spreadAed = roundMoney(maxAed - minAed);

  return {
    count: pairs.length,
    minUsd,
    maxUsd,
    spreadUsd,
    minAed,
    maxAed,
    spreadAed,
  };
}

