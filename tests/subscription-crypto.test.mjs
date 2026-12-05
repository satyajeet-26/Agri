import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { loadTypeScriptModule } from "./load-typescript.mjs";

const { verifyHmacSignature } = loadTypeScriptModule("../src/lib/subscription-crypto.ts");

const secret = "local-test-secret";
const message = "order_test_01|pay_test_01";
const signature = createHmac("sha256", secret).update(message).digest("hex");

test("accepts a valid Razorpay-style HMAC signature", () => {
  assert.equal(verifyHmacSignature(message, signature, secret), true);
});

test("rejects altered message, secret, and malformed signatures", () => {
  assert.equal(verifyHmacSignature(`${message}-changed`, signature, secret), false);
  assert.equal(verifyHmacSignature(message, signature, `${secret}-changed`), false);
  assert.equal(verifyHmacSignature(message, "not-a-signature", secret), false);
  assert.equal(verifyHmacSignature(message, "a".repeat(64), secret), false);
});

test("signature is bound to the exact order and payment pair", () => {
  assert.equal(
    verifyHmacSignature("order_test_02|pay_test_01", signature, secret),
    false
  );
});
