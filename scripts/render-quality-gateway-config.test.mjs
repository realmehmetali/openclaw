import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildQualityGatewayConfig,
  parseQualityGatewayPort,
  qualityGatewayAgentIds,
} from "./render-quality-gateway-config.mjs";

test("quality gateway is bounded, stateless and research-only", () => {
  const config = buildQualityGatewayConfig({
    port: 10000,
    defaultModel: "openai/gpt-5.6-terra",
    models: "openai/gpt-5.6-luna,openai/gpt-5.6-sol",
    lastTouchedAt: "2026-07-15T00:00:00.000Z",
  });
  assert.equal(config.gateway.port, 10000);
  assert.equal(config.gateway.bind, "lan");
  assert.equal(config.gateway.auth.mode, "token");
  assert.equal(config.gateway.http.endpoints.responses.enabled, true);
  assert.equal(config.gateway.http.endpoints.chatCompletions.enabled, false);
  assert.equal(config.agents.defaults.skipBootstrap, true);
  assert.equal(config.agents.defaults.contextInjection, "never");
  assert.deepEqual(config.agents.defaults.skills, []);
  assert.equal(config.agents.defaults.heartbeat.every, "0m");
  assert.equal(config.agents.defaults.maxConcurrent, 3);
  assert.deepEqual(config.tools.allow, ["web_search", "web_fetch"]);
  assert.equal(config.tools.web.search.openaiCodex.contextSize, "low");
  assert.deepEqual(
    config.agents.list.slice(1).map((agent) => agent.id),
    [...qualityGatewayAgentIds],
  );
  assert.deepEqual(Object.keys(config.agents.defaults.models), [
    "openai/gpt-5.6-terra",
    "openai/gpt-5.6-luna",
    "openai/gpt-5.6-sol",
  ]);
});

test("quality gateway rejects invalid ports", () => {
  assert.throws(() => parseQualityGatewayPort("0"), /integer from 1 to 65535/);
  assert.throws(() => parseQualityGatewayPort("abc"), /integer from 1 to 65535/);
});

test("production image contains the quality gateway entrypoint and config", () => {
  const dockerfile = readFileSync(new URL("../Dockerfile", import.meta.url), "utf8");
  assert.match(
    dockerfile,
    /COPY --from=runtime-assets[^\n]*render-quality-gateway-config\.mjs[^\n]*render-quality-gateway\.mjs \.\/scripts\//,
  );
});
