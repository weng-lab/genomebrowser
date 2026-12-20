import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Whether `request` comes from this deployment's scheduled jobs: Vercel sends `CRON_SECRET` as a
 * bearer token. Without a secret configured, no request does.
 */
export function isCronRequest(
  request: Request,
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const secret = env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
