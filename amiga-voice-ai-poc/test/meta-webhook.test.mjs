import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyMetaSignature } from "../src/meta-webhook.mjs";

test("Meta webhook signature is verified", () => {
  const body = Buffer.from("{\"ok\":true}");
  const secret = "app-secret";
  const digest = createHmac("sha256", secret).update(body).digest("hex");
  assert.equal(verifyMetaSignature(body, "sha256=" + digest, secret), true);
  assert.equal(verifyMetaSignature(body, "sha256=00", secret), false);
});
