import { createHash, timingSafeEqual } from "node:crypto";

const APPROVED_TARGET_SHA256 = "655b8c4cc428434b78c8269695f94c9252796327d13c8cab09373aa37facf149";

export function assertAllowedTarget(value) {
  if (typeof value !== "string" || !/^\+[1-9]\d{7,14}$/.test(value)) {
    const error = new Error("Target is not on the POC allowlist");
    error.code = "TARGET_NOT_ALLOWED";
    throw error;
  }
  const supplied = Buffer.from(createHash("sha256").update(value, "utf8").digest("hex"));
  const expected = Buffer.from(APPROVED_TARGET_SHA256);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    const error = new Error("Target is not on the POC allowlist");
    error.code = "TARGET_NOT_ALLOWED";
    throw error;
  }
  return value;
}

export function assertCallEnabled(value) {
  if (value !== "true") {
    const error = new Error("POC calling is disabled");
    error.code = "CALLING_DISABLED";
    throw error;
  }
}

export function hasValidBearer(header, expected) {
  if (!expected || typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7));
  const wanted = Buffer.from(expected);
  return supplied.length === wanted.length && timingSafeEqual(supplied, wanted);
}
