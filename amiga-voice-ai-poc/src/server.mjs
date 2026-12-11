import http from "node:http";
import { randomUUID } from "node:crypto";
import { loadConfig } from "./config.mjs";
import { assertAllowedTarget, assertCallEnabled, hasValidBearer } from "./safety.mjs";
import { placeWhatsAppCall, hangup } from "./openai-live.mjs";
import { CallTimeline } from "./timeline.mjs";
import { CallStore } from "./store.mjs";
import { buildCallSummary } from "./summary.mjs";
import { extractMetaCallEvents, verifyMetaSignature } from "./meta-webhook.mjs";

const config = loadConfig();
const store = new CallStore();
const timelines = new Map();
const handles = new Map();
const callTimers = new Map();

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(json),
    "cache-control": "no-store"
  });
  res.end(json);
}

async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function requireAdmin(req) {
  if (!hasValidBearer(req.headers.authorization, config.adminToken)) {
    const error = new Error("Unauthorized");
    error.status = 401;
    throw error;
  }
}

function currentActiveCall() {
  return store.list().find((record) => ["creating", "ringing", "connected"].includes(record.status));
}

function clearCallTimer(id) {
  const timer = callTimers.get(id);
  if (timer) clearTimeout(timer);
  callTimers.delete(id);
}

function armCostCap(id) {
  if (callTimers.has(id)) return;
  const timer = setTimeout(async () => {
    try {
      const record = store.get(id);
      if (record?.session_id && record.status === "connected") {
        await hangup(config, record.session_id);
        await store.update(id, { status: "hangup_requested_by_cost_cap" });
      }
    } catch (error) {
      console.error("automatic hangup failed", error.message);
    } finally {
      callTimers.delete(id);
    }
  }, config.maxConnectedSeconds * 1000);
  callTimers.set(id, timer);
}

async function startCall(req, res) {
  requireAdmin(req);
  assertCallEnabled(config.callEnabled);
  if (currentActiveCall()) return send(res, 409, { error: "A POC call is already active" });

  const raw = await readBody(req);
  const body = raw.length ? JSON.parse(raw.toString("utf8")) : {};
  const confirmedTarget = assertAllowedTarget(body.confirm_target);
  if (confirmedTarget !== config.allowedTarget) {
    return send(res, 403, { error: "Target confirmation does not match the configured allowlist" });
  }

  const id = randomUUID();
  const timeline = new CallTimeline();
  timelines.set(id, timeline);
  await store.create({
    id,
    target: config.allowedTarget,
    status: "creating",
    created_at: new Date().toISOString(),
    max_connected_seconds: config.maxConnectedSeconds,
    session_id: null,
    meta_events: [],
    meta_cost_usd: null,
    evidence: timeline.snapshot()
  });

  const onEvent = async (event) => {
    try {
      const current = store.get(id);
      if (!current) return;
      if (event.type === "poc.session.created") {
        await store.update(id, { session_id: event.session_id });
        return;
      }
      timeline.accept(event);
      const evidence = timeline.snapshot();
      let status = current.status;
      if (event.type === "transport.ringing") status = "ringing";
      if (event.type === "transport.answered") {
        status = "connected";
        armCostCap(id);
      }
      if (event.type === "transport.failed") {
        status = "failed";
        clearCallTimer(id);
      }
      if (event.type === "session.closed") {
        status = evidence.verified.successful_poc ? "verified_success" : "closed_unverified";
        clearCallTimer(id);
      }
      const updated = await store.update(id, { status, evidence });
      if (event.type === "session.closed") {
        await store.update(id, { summary: buildCallSummary(updated) });
        handles.delete(id);
      }
    } catch (error) {
      console.error("event handling failed", error.message);
    }
  };

  try {
    const handle = await placeWhatsAppCall(config, config.allowedTarget, onEvent);
    handles.set(id, handle);
    await store.update(id, { session_id: handle.sessionId });
    return send(res, 202, {
      id,
      session_id: handle.sessionId,
      target: config.allowedTarget,
      max_connected_seconds: config.maxConnectedSeconds,
      status_url: "/admin/calls/" + id
    });
  } catch (error) {
    clearCallTimer(id);
    await store.update(id, {
      status: "failed",
      failure: { code: error.code || "UNKNOWN", message: error.message, details: error.details || null }
    });
    return send(res, 502, { id, error: error.message, code: error.code || "UNKNOWN" });
  }
}

async function metaWebhook(req, res, url) {
  if (req.method === "GET") {
    if (url.searchParams.get("hub.verify_token") !== config.metaWebhookVerifyToken) {
      return send(res, 403, { error: "Invalid verify token" });
    }
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end(url.searchParams.get("hub.challenge") || "");
  }
  const raw = await readBody(req);
  if (!verifyMetaSignature(raw, req.headers["x-hub-signature-256"], config.metaAppSecret)) {
    return send(res, 401, { error: "Invalid Meta signature" });
  }
  const events = extractMetaCallEvents(JSON.parse(raw.toString("utf8")));
  const active = currentActiveCall();
  if (active && events.length) {
    await store.update(active.id, { meta_events: [...(active.meta_events || []), ...events] });
  }
  return send(res, 200, { received: events.length });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, {
        ok: true,
        service: "amiga-voice-ai-poc",
        calling_enabled: config.callEnabled === "true",
        target_allowlist_size: 1,
        max_connected_seconds: config.maxConnectedSeconds
      });
    }
    if (url.pathname === "/webhooks/meta" && ["GET", "POST"].includes(req.method)) {
      return await metaWebhook(req, res, url);
    }
    if (req.method === "POST" && url.pathname === "/admin/calls") return await startCall(req, res);

    const match = url.pathname.match(/^\/admin\/calls\/([0-9a-f-]+)(?:\/(hangup))?$/);
    if (match) {
      requireAdmin(req);
      const record = store.get(match[1]);
      if (!record) return send(res, 404, { error: "Not found" });
      if (req.method === "GET" && !match[2]) return send(res, 200, record);
      if (req.method === "POST" && match[2] === "hangup") {
        if (!record.session_id) return send(res, 409, { error: "Session not ready" });
        await hangup(config, record.session_id);
        return send(res, 202, { status: "hangup_requested" });
      }
    }
    return send(res, 404, { error: "Not found" });
  } catch (error) {
    const status = error.status || (error instanceof SyntaxError ? 400 : 500);
    return send(res, status, { error: error.message, code: error.code || null });
  }
});

server.listen(config.port, "0.0.0.0", () => {
  console.log("AMIGA Voice AI POC listening on port " + config.port);
});
