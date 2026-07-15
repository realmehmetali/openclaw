const QUALITY_AGENT_IDS = Object.freeze([
  "fleet-judge",
  "fleet-build",
  "fleet-ground-truth",
  "fleet-forecast",
  "fleet-resolution-verdict",
  "fleet-resolution",
]);

const DEFAULT_MODEL = "openai/gpt-5.6-terra";
const DEFAULT_MODELS = Object.freeze([
  "openai/gpt-5.6-luna",
  "openai/gpt-5.6-terra",
  "openai/gpt-5.6-sol",
]);

function unique(values) {
  return [...new Set(values.map((value) => String(value).trim()).filter(Boolean))];
}

export function parseQualityGatewayPort(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(
      `quality gateway port must be an integer from 1 to 65535, received ${JSON.stringify(value)}`,
    );
  }
  return parsed;
}

export function parseQualityModels(value, defaultModel = DEFAULT_MODEL) {
  const requested = String(value ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);
  return unique([defaultModel, ...(requested.length > 0 ? requested : DEFAULT_MODELS)]);
}

export function buildQualityGatewayConfig({
  port,
  defaultModel = DEFAULT_MODEL,
  models = DEFAULT_MODELS,
  lastTouchedAt = new Date().toISOString(),
}) {
  const allowedModels = parseQualityModels(models, defaultModel);
  return {
    meta: {
      lastTouchedVersion: "2026.7.1-quality-research-v1",
      lastTouchedAt,
    },
    agents: {
      defaults: {
        model: defaultModel,
        models: Object.fromEntries(
          allowedModels.map((model) => [
            model,
            {
              params: { thinking: model.endsWith("gpt-5.6-sol") ? "medium" : "low" },
            },
          ]),
        ),
        skills: [],
        skipBootstrap: true,
        contextInjection: "never",
        heartbeat: { every: "0m" },
        maxConcurrent: 3,
        thinkingDefault: "low",
        verboseDefault: "off",
      },
      list: [
        { id: "main", default: true, name: "Fleet quality research" },
        ...QUALITY_AGENT_IDS.map((id) => ({ id, name: `Quality ${id}` })),
      ],
    },
    tools: {
      allow: ["web_search", "web_fetch"],
      web: {
        search: {
          enabled: true,
          provider: "codex",
          openaiCodex: { enabled: true, mode: "live", contextSize: "low" },
        },
      },
    },
    gateway: {
      mode: "local",
      port: parseQualityGatewayPort(port),
      bind: "lan",
      auth: {
        mode: "token",
        allowTailscale: false,
        rateLimit: {
          maxAttempts: 10,
          windowMs: 60_000,
          lockoutMs: 300_000,
          exemptLoopback: true,
        },
      },
      controlUi: { enabled: false, basePath: "/openclaw" },
      http: {
        endpoints: {
          responses: { enabled: true, files: { urlAllowlist: [] }, images: { urlAllowlist: [] } },
          chatCompletions: { enabled: false },
        },
      },
      tailscale: { mode: "off", resetOnExit: false },
    },
    canvasHost: { enabled: false },
    browser: { enabled: false },
    plugins: {
      enabled: true,
      allow: ["openai", "codex"],
      bundledDiscovery: "allowlist",
      entries: { codex: { enabled: true } },
    },
    logging: { level: "info" },
  };
}

export const qualityGatewayAgentIds = QUALITY_AGENT_IDS;
