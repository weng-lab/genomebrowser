import { createHash } from "node:crypto";
import { getVercelOidcToken } from "@vercel/oidc";

// Imported by both Next.js and Eve's Nitro runtime, so this file cannot import `server-only`.

/**
 * Namespace prefix shared by the command relay, scoped MCP credentials, and
 * Eve conversation bindings so older previews never reach a newer deployment's
 * browser tabs or credentials.
 */
export function agentRedisNamespace(env: NodeJS.ProcessEnv = process.env) {
  const namespace = [env.VERCEL_DEPLOYMENT_ID, env.VERCEL_URL, env.GB_AGENT_NAMESPACE]
    .map((value) => value?.trim())
    .find(Boolean);
  return `gb:${namespace ?? "local"}`;
}

/** Session event channels span deployments of the same project, target environment and database. */
export function sessionRedisNamespace(env: NodeJS.ProcessEnv = process.env) {
  const project = env.VERCEL_PROJECT_ID;
  const environment = env.VERCEL_ENV;
  // Local dev servers and tests can inherit Vercel settings but have their own Redis namespace.
  if (
    env.NODE_ENV !== "production" ||
    !project ||
    (environment !== "production" && environment !== "preview")
  ) {
    return agentRedisNamespace(env);
  }

  // Match connectDatabase's precedence. A branch can override the database within Preview.
  const database = env.INSTANCE_CONNECTION_NAME
    ? [env.INSTANCE_CONNECTION_NAME, env.DB_NAME]
    : [env.DATABASE_URL];
  if (database.some((value) => !value)) return agentRedisNamespace(env);

  // Keep connection strings and credentials out of Redis channel names.
  const scope = JSON.stringify([project, env.VERCEL_TARGET_ENV || environment, ...database]);
  return `gb:db:${createHash("sha256").update(scope).digest("hex")}`;
}

/**
 * Base origin for server-to-server calls from Eve back to this deployment.
 * Always comes from deployment configuration, never from an incoming Host or Origin header.
 */
export function agentAppOrigin(env: NodeJS.ProcessEnv = process.env) {
  const override = env.GB_AGENT_APP_ORIGIN?.trim();
  if (override) return override;

  // Production Clerk cookies are scoped to the app's domain.
  const productionHost =
    env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const host = productionHost || env.VERCEL_URL;
  return host ? `https://${host}` : "http://localhost:3000";
}

/**
 * Workload identity headers that pass Vercel Preview Deployment Protection on
 * same-deployment callbacks. This does NOT authorize a user.
 */
export async function agentDeploymentHeaders(): Promise<Record<string, string>> {
  return process.env.VERCEL
    ? { "x-vercel-trusted-oidc-idp-token": await getVercelOidcToken() }
    : {};
}
