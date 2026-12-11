import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import { assertAllowedTarget } from "./safety.mjs";
import { buildHebrewPrompt, OPENING_LINE } from "./prompt.mjs";

const CREATE_URL = "https://api.openai.com/v1/live/sessions";

async function apiFetch(apiKey, url, init = {}) {
  return fetch(url, {
    ...init,
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  });
}

export async function placeWhatsAppCall(config, target, onEvent) {
  const safeTarget = assertAllowedTarget(target);
  const requestedAt = Date.now();
  const body = {
    session: {
      model: config.model,
      instructions: buildHebrewPrompt(),
      audio: { output: { voice: "marin" } },
      delegation: { type: "client" }
    },
    transport: {
      type: "sip",
      destination: safeTarget,
      trunk: {
        provider_url: "sips:wa.meta.vc:5061",
        auth: {
          type: "digest",
          username: config.metaBusinessPhone,
          password: config.metaSipPassword
        },
        caller_number: config.metaBusinessPhone
      }
    }
  };

  const response = await apiFetch(config.openaiApiKey, CREATE_URL, {
    method: "POST",
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.session?.id) {
    const error = new Error("OpenAI Live session creation failed: " + response.status);
    error.code = payload.error?.code || "LIVE_CREATE_FAILED";
    error.details = payload.error?.message || null;
    throw error;
  }

  const sessionId = payload.session.id;
  onEvent?.({ type: "poc.session.created", session_id: sessionId, requested_at: requestedAt, received_at: Date.now() });

  const socket = new WebSocket(
    "wss://api.openai.com/v1/live/sessions/" + encodeURIComponent(sessionId) + "/attach",
    { headers: { Authorization: "Bearer " + config.openaiApiKey } }
  );
  let greetingRequested = false;

  socket.on("open", () => onEvent?.({ type: "poc.sideband.open", session_id: sessionId }));
  socket.on("message", (raw) => {
    let event;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      onEvent?.({ type: "poc.sideband.invalid_json", session_id: sessionId });
      return;
    }
    onEvent?.(event);
    if (event.type === "transport.answered" && !greetingRequested) {
      greetingRequested = true;
      socket.send(JSON.stringify({
        type: "session.commentary.append",
        event_id: "opening-" + randomUUID(),
        content: "התחל לדבר עכשיו. אמור תחילה בדיוק את המשפט הבא ללא שינוי: " + OPENING_LINE
      }));
    }
  });
  socket.on("error", (error) => onEvent?.({
    type: "poc.sideband.error",
    session_id: sessionId,
    error: { message: error.message }
  }));
  socket.on("close", (code, reason) => onEvent?.({
    type: "poc.sideband.closed",
    session_id: sessionId,
    code,
    reason: reason.toString()
  }));

  return { sessionId, socket };
}

export async function hangup(config, sessionId) {
  const response = await apiFetch(
    config.openaiApiKey,
    "https://api.openai.com/v1/live/sessions/" + encodeURIComponent(sessionId) + "/hangup",
    { method: "POST", body: "" }
  );
  if (!response.ok) throw new Error("Hangup failed: " + response.status);
}
