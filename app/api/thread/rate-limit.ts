import { getRequestExecutionContext } from "vinext/shims/request-context";
import { getRuntimeBindings } from "@/lib/runtime-env";

export const RATE_LIMIT_MAX = 20;
export const RATE_LIMIT_WINDOW_SECONDS = 60;

export type RateLimitDecision = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

function hasControlCharacters(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });
}

function clientAddress(request: Request) {
  const candidate = request.headers.get("cf-connecting-ip")?.trim() ?? "";
  if (!candidate || candidate.length > 64 || hasControlCharacters(candidate)) {
    return "unknown";
  }
  return candidate;
}

async function hmac(value: string, secret: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return Array.from(new Uint8Array(signature), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function rateLimitHeaders(decision: RateLimitDecision) {
  return {
    "RateLimit-Limit": String(decision.limit),
    "RateLimit-Remaining": String(decision.remaining),
    "RateLimit-Reset": String(decision.resetAt),
  };
}

export async function consumeRateLimit(request: Request): Promise<RateLimitDecision> {
  const runtime = getRuntimeBindings();
  if (!runtime.DB) throw new Error("Rate-limit database binding is unavailable");

  const configuredSecret = runtime.RATE_LIMIT_HMAC_KEY?.trim();
  const secret =
    configuredSecret ||
    (process.env.NODE_ENV === "development"
      ? "local-development-only-rate-limit-key"
      : "");
  if (secret.length < 32) throw new Error("Rate-limit HMAC secret is unavailable");

  const now = Math.floor(Date.now() / 1_000);
  const windowStart = now - (now % RATE_LIMIT_WINDOW_SECONDS);
  const resetAt = windowStart + RATE_LIMIT_WINDOW_SECONDS;
  const clientHash = await hmac(clientAddress(request), secret);
  const bucket = `${clientHash}:${windowStart}`;

  const row = await runtime.DB.prepare(
    `INSERT INTO rate_limits
      (bucket, client_hash, window_start, request_count, updated_at, expires_at)
     VALUES (?, ?, ?, 1, ?, ?)
     ON CONFLICT(bucket) DO UPDATE SET
       request_count = request_count + 1,
       updated_at = excluded.updated_at
     RETURNING request_count`,
  )
    .bind(bucket, clientHash, windowStart, now, resetAt + RATE_LIMIT_WINDOW_SECONDS)
    .first<{ request_count: number }>();

  if (!row || !Number.isInteger(row.request_count)) {
    throw new Error("Rate-limit database did not return a counter");
  }

  const cleanup = runtime.DB.prepare(
    "DELETE FROM rate_limits WHERE expires_at < ?",
  )
    .bind(now)
    .run()
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({
          event: "rate_limit_cleanup_failed",
          error: error instanceof Error ? error.message : "Unknown error",
        }),
      );
    });
  const context = getRequestExecutionContext();
  if (context) context.waitUntil(cleanup);
  else await cleanup;

  return {
    allowed: row.request_count <= RATE_LIMIT_MAX,
    limit: RATE_LIMIT_MAX,
    remaining: Math.max(0, RATE_LIMIT_MAX - row.request_count),
    resetAt,
  };
}
