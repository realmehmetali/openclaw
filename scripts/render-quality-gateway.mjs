#!/usr/bin/env node

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  buildQualityGatewayConfig,
  parseQualityGatewayPort,
} from "./render-quality-gateway-config.mjs";

const stateDir = process.env.OPENCLAW_STATE_DIR || "/var/openclaw-quality";
const configPath = process.env.OPENCLAW_CONFIG_PATH || join(stateDir, "openclaw.json");
const port = parseQualityGatewayPort(process.env.PORT || "10000");
const token = process.env.OPENCLAW_GATEWAY_TOKEN?.trim() || "";
const defaultModel = process.env.OPENCLAW_DEFAULT_MODEL?.trim() || "openai/gpt-5.6-terra";
const models = process.env.OPENCLAW_EXTRA_MODELS || "";

if (!token) {
  throw new Error("OPENCLAW_GATEWAY_TOKEN is required");
}

async function bootstrapAuthProfiles() {
  const encoded = process.env.OPENCLAW_AUTH_PROFILES_B64?.trim() || "";
  if (!encoded) {
    return;
  }
  const sqliteAuth = join(stateDir, "agents", "main", "agent", "openclaw-agent.sqlite");
  if (existsSync(sqliteAuth)) {
    return;
  }

  const decoded = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  if (!decoded || typeof decoded !== "object" || typeof decoded.profiles !== "object") {
    throw new Error("OPENCLAW_AUTH_PROFILES_B64 must encode an auth profiles object");
  }
  const authPath = join(stateDir, "agents", "main", "agent", "auth-profiles.json");
  await mkdir(dirname(authPath), { recursive: true, mode: 0o700 });
  let existing = { version: 1, profiles: {} };
  if (existsSync(authPath)) {
    const raw = await readFile(authPath, "utf8");
    if (raw.trim()) {
      existing = JSON.parse(raw);
    }
  }
  const merged = {
    version: 1,
    profiles: { ...decoded.profiles, ...existing.profiles },
  };
  await writeFile(authPath, `${JSON.stringify(merged, null, 2)}\n`, { mode: 0o600 });
}

await mkdir(stateDir, { recursive: true, mode: 0o700 });
await mkdir(dirname(configPath), { recursive: true, mode: 0o700 });
await bootstrapAuthProfiles();
const config = buildQualityGatewayConfig({ port, defaultModel, models });
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });

console.log(`[quality-gateway] starting reviewed research runtime on port ${port}`);
console.log(`[quality-gateway] models ${Object.keys(config.agents.defaults.models).join(",")}`);

const child = spawn("openclaw", ["gateway", "run", "--port", String(port)], {
  stdio: "inherit",
  env: {
    ...process.env,
    OPENCLAW_STATE_DIR: stateDir,
    OPENCLAW_CONFIG_PATH: configPath,
    OPENCLAW_WORKSPACE_DIR: process.env.OPENCLAW_WORKSPACE_DIR || "/tmp/openclaw-quality-workspace",
  },
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => child.kill(signal));
}
child.once("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
