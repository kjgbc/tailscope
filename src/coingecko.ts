/**
 * CoinGecko API client (free / public endpoints + optional Analyst key).
 *
 * - With COINGECKO_API_KEY set, requests carry `x-cg-pro-api-key` and use
 *   the Pro base URL; without it, the public demo base URL is used.
 * - Every function returns `null` on any failure (no key, no network,
 *   rate limit, bad payload) so callers can always fall back to the
 *   bundled snapshot in data/sample-tokens.json. The demo never depends
 *   on the network.
 *
 * Endpoints used (CoinGecko Onchain API, Solana network):
 *   GET /onchain/networks/solana/tokens/multi/{addresses}
 *   GET /onchain/networks/solana/tokens/{address}
 *   GET /onchain/networks/solana/new_pools
 */

const PUBLIC_BASE = "https://api.coingecko.com/api/v3";
const PRO_BASE = "https://pro-api.coingecko.com/api/v3";

export interface GeckoToken {
  mint: string;
  symbol: string;
  name: string;
  priceUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  poolAgeDays?: number;
}

export function apiKey(): string | undefined {
  const k = process.env.COINGECKO_API_KEY;
  return k && k.trim() ? k.trim() : undefined;
}

export function baseUrl(): string {
  return apiKey() ? PRO_BASE : PUBLIC_BASE;
}

async function getJson(
  path: string,
  timeoutMs = 8000,
): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { accept: "application/json" };
    const key = apiKey();
    if (key) headers["x-cg-pro-api-key"] = key;
    const res = await fetch(`${baseUrl()}${path}`, {
      headers,
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function toGeckoToken(raw: any): GeckoToken | null {
  if (!raw || typeof raw !== "object") return null;
  const attrs = raw.attributes ?? raw;
  const mint = raw.id ?? attrs.address ?? "";
  if (!mint || typeof mint !== "string") return null;
  const price = Number(attrs.price_usd ?? attrs.priceUsd ?? NaN);
  return {
    mint,
    symbol: String(attrs.symbol ?? attrs.name ?? "?"),
    name: String(attrs.name ?? attrs.symbol ?? "?"),
    priceUsd: Number.isFinite(price) ? price : 0,
    liquidityUsd: Number(attrs.reserve_in_usd ?? attrs.liquidity_usd ?? 0) || 0,
    volume24hUsd: Number(attrs.volume_usd?.h24 ?? attrs.volume_24h ?? 0) || 0,
  };
}

/** Fetch market data for up to 30 Solana token mints in one call. */
export async function fetchSolanaTokens(
  mints: string[],
): Promise<GeckoToken[] | null> {
  if (mints.length === 0) return [];
  const chunk = mints.slice(0, 30).join(",");
  const json = await getJson(
    `/onchain/networks/solana/tokens/multi/${encodeURIComponent(chunk)}`,
  );
  const list = (json as any)?.data;
  if (!Array.isArray(list)) return null;
  return list.map(toGeckoToken).filter((t): t is GeckoToken => t !== null);
}

/** Fetch a single Solana token by mint address. */
export async function fetchSolanaToken(
  mint: string,
): Promise<GeckoToken | null> {
  const json = await getJson(
    `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}`,
  );
  const data = (json as any)?.data;
  return data ? toGeckoToken(data) : null;
}

/**
 * Try the live CoinGecko API; on any failure return null so the caller
 * falls back to the bundled snapshot. Never throws.
 */
export async function fetchLiveOrNull(
  mints: string[],
): Promise<GeckoToken[] | null> {
  try {
    return await fetchSolanaTokens(mints);
  } catch {
    return null;
  }
}
