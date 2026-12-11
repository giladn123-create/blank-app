import test from "node:test";
import assert from "node:assert/strict";
import { assertAllowedTarget, hasValidBearer } from "../src/safety.mjs";

test("unapproved and missing targets are rejected", () => {
  assert.throws(() => assertAllowedTarget("+972500000000"), { code: "TARGET_NOT_ALLOWED" });
  assert.throws(() => assertAllowedTarget(undefined), { code: "TARGET_NOT_ALLOWED" });
});

test("admin bearer is checked without loose comparison", () => {
  assert.equal(hasValidBearer("Bearer secret", "secret"), true);
  assert.equal(hasValidBearer("Bearer wrong", "secret"), false);
  assert.equal(hasValidBearer("", "secret"), false);
});
