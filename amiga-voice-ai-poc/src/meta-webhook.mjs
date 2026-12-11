import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret || !signatureHeader?.startsWith("sha256=")) return false;
  const supplied = Buffer.from(signatureHeader.slice(7), "hex");
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody).digest("hex"), "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function extractMetaCallEvents(payload) {
  const result = [];
  for (const entry of payload?.entry || []) {
    for (const change of entry?.changes || []) {
      for (const call of change?.value?.calls || []) {
        result.push({
          id: call.id || call.call_id || null,
          status: call.status || call.event || null,
          direction: call.direction || null,
          timestamp: call.timestamp || null,
          raw: call
        });
      }
    }
  }
  return result;
}
