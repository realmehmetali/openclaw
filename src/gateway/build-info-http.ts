import type { IncomingMessage, ServerResponse } from "node:http";
import { createRequire } from "node:module";
import type { AuthRateLimiter } from "./auth-rate-limit.js";
import type { ResolvedGatewayAuth } from "./auth.js";
import { sendGatewayAuthFailure, sendJson, sendMethodNotAllowed } from "./http-common.js";
import { authorizeGatewayHttpRequestOrReply } from "./http-utils.js";

export const RESEARCH_GATEWAY_CONFIGURATION_ID = "openclaw-research-responses.v1";

function resolveBuiltCommit(): string | null {
  const envCommit = process.env.GIT_COMMIT?.trim() || process.env.GIT_SHA?.trim();
  if (envCommit && /^[a-f0-9]{40}$/iu.test(envCommit)) {
    return envCommit.toLowerCase();
  }
  const require = createRequire(import.meta.url);
  for (const candidate of ["../build-info.json", "../../dist/build-info.json"]) {
    try {
      const value = (require(candidate) as { commit?: unknown }).commit;
      if (typeof value === "string" && /^[a-f0-9]{40}$/iu.test(value.trim())) {
        return value.trim().toLowerCase();
      }
    } catch {
      // Packaged and source layouts have different relative build-info paths.
    }
  }
  return null;
}

type BuildInfoHttpOptions = {
  auth: ResolvedGatewayAuth;
  trustedProxies?: string[];
  allowRealIpFallback?: boolean;
  rateLimiter?: AuthRateLimiter;
  resolveCommit?: () => string | null;
};

/** Authenticated runtime identity for callers that pin custom gateway behavior. */
export async function handleBuildInfoHttpRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: BuildInfoHttpOptions,
): Promise<boolean> {
  const requestPath = new URL(req.url ?? "/", "http://localhost").pathname;
  if (requestPath !== "/build-info") {
    return false;
  }
  if (req.method !== "GET") {
    sendMethodNotAllowed(res, "GET");
    return true;
  }
  if (opts.auth.mode === "none") {
    sendGatewayAuthFailure(res, { ok: false, reason: "unauthorized" });
    return true;
  }
  const requestAuth = await authorizeGatewayHttpRequestOrReply({
    req,
    res,
    auth: opts.auth,
    trustedProxies: opts.trustedProxies,
    allowRealIpFallback: opts.allowRealIpFallback,
    rateLimiter: opts.rateLimiter,
  });
  if (!requestAuth) {
    return true;
  }
  const commit = (opts.resolveCommit ?? resolveBuiltCommit)();
  if (!commit) {
    sendJson(res, 503, { error: { message: "Build commit unavailable." } });
    return true;
  }
  sendJson(res, 200, { commit, configurationId: RESEARCH_GATEWAY_CONFIGURATION_ID });
  return true;
}
