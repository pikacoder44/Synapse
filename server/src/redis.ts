import { Redis } from '@upstash/redis';
import { isProduction } from './config.js';

/** Upstash's own variable names first, then the ones Vercel's KV integration creates. */
const PAIRS = [
  ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
  ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
] as const;

/** null when Redis is not, or not properly, configured. Logs variable names only, never values. */
function readRedisConfig(): { url: string; token: string } | null {
  const pair = PAIRS.find(([u, t]) => process.env[u] || process.env[t]);
  if (!pair) return null;
  const [urlName, tokenName] = pair;
  const url = process.env[urlName]?.trim();
  const token = process.env[tokenName]?.trim();
  if (!url || !token) {
    console.error(`Redis disabled: set both ${urlName} and ${tokenName}, or neither.`);
    return null;
  }
  const parsed = URL.canParse(url) ? new URL(url) : null;
  // Plain http only for a local fake outside production
  const local = !isProduction && parsed?.protocol === 'http:' && parsed.hostname === '127.0.0.1';
  if (parsed?.protocol !== 'https:' && !local) {
    console.error(`Redis disabled: ${urlName} must be an https URL.`);
    return null;
  }
  return { url, token };
}

const config = readRedisConfig();

/**
 * The shared client, or null. Constructing it makes no request. Every command gives up after one
 * second and is not retried: each caller has a fallback, and a player is waiting.
 * shortcut: no circuit breaker, so during an outage each command costs up to 1 s; add one if outages recur.
 */
export const redis: Redis | null = config
  ? new Redis({
      ...config,
      signal: () => AbortSignal.timeout(1000),
      retry: false,
      enableAutoPipelining: false,
      enableTelemetry: false,
    })
  : null;

/** Keeps production, preview and development apart if they share one database. */
export const redisKey = (key: string) =>
  `synapse:${process.env.VERCEL_ENV || process.env.NODE_ENV || 'development'}:${key}`;

/** The client's error messages can quote the command, keys and values included: log the name only. */
export function logRedisError(what: string, err: unknown): void {
  console.error(`Redis ${what} failed:`, err instanceof Error ? err.name : 'unknown error');
}

export async function redisStatus(): Promise<'ok' | 'unavailable' | 'not_configured'> {
  if (!redis) return 'not_configured';
  try {
    await redis.ping();
    return 'ok';
  } catch (err) {
    logRedisError('ping', err);
    return 'unavailable';
  }
}
