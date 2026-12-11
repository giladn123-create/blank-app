import { assertAllowedTarget } from "./safety.mjs";

function required(env, name) {
  const value = env[name];
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value;
}

function e164(value, name) {
  if (!/^\+[1-9]\d{7,14}$/.test(value)) throw new Error(name + " must be E.164");
  return value;
}

function boundedInteger(value, name, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(name + " must be an integer between " + min + " and " + max);
  }
  return number;
}

export function loadConfig(env = process.env) {
  const allowedTarget = e164(required(env, "POC_ALLOWED_TARGET_E164"), "POC_ALLOWED_TARGET_E164");
  assertAllowedTarget(allowedTarget);
  return Object.freeze({
    port: Number(env.PORT || 3000),
    openaiApiKey: required(env, "OPENAI_API_KEY"),
    model: env.OPENAI_LIVE_MODEL || "gpt-live-1.1",
    metaBusinessPhone: e164(required(env, "META_BUSINESS_PHONE_E164"), "META_BUSINESS_PHONE_E164"),
    metaSipPassword: required(env, "META_SIP_PASSWORD"),
    adminToken: required(env, "POC_ADMIN_TOKEN"),
    callEnabled: env.POC_CALL_ENABLED || "false",
    maxConnectedSeconds: boundedInteger(env.POC_MAX_CONNECTED_SECONDS || "90", "POC_MAX_CONNECTED_SECONDS", 15, 180),
    metaAppSecret: env.META_APP_SECRET || "",
    metaWebhookVerifyToken: env.META_WEBHOOK_VERIFY_TOKEN || "",
    allowedTarget
  });
}
