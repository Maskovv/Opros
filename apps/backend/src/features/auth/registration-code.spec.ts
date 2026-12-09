import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canCheckRegistrationCode,
  createRegistrationCode,
  digestRegistrationCode,
  REGISTRATION_CODE_MS,
} from "./registration-code";

void test("generates six digits and binds the HMAC to the request and leading zeros", () => {
  assert.match(createRegistrationCode(), /^\d{6}$/u);
  const digest = digestRegistrationCode("fixture-secret", "request", "004219");
  assert.match(digest, /^[a-f0-9]{64}$/u);
  assert.notEqual(
    digest,
    digestRegistrationCode("fixture-secret", "new", "004219"),
  );
  assert.notEqual(
    digest,
    digestRegistrationCode("fixture-secret", "request", "4219"),
  );
});

void test("stops checking a code at fifteen minutes or five failed attempts", () => {
  const expiry = new Date(REGISTRATION_CODE_MS);
  assert.equal(REGISTRATION_CODE_MS, 15 * 60_000);
  assert.equal(
    canCheckRegistrationCode(expiry, 4, new Date(+expiry - 1)),
    true,
  );
  assert.equal(canCheckRegistrationCode(expiry, 4, expiry), false);
  assert.equal(
    canCheckRegistrationCode(expiry, 5, new Date(+expiry - 1)),
    false,
  );
});
