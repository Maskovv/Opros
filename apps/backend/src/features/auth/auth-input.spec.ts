import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  registrationInput,
  sessionCookie,
  tokenFromCookie,
} from "./auth-input";

void test("requires explicit consent and rejects client-assigned roles", () => {
  const body = {
    email: "account@example.test",
    password: "sample-password",
    consent: true,
    consentVersion: "demo",
  };
  assert.equal(registrationInput.safeParse(body).success, true);
  assert.equal(
    registrationInput.safeParse({ ...body, role: "admin" }).success,
    false,
  );
  assert.equal(
    registrationInput.safeParse({ ...body, consent: false }).success,
    false,
  );
});

void test("creates an HttpOnly cookie and reads only the expected opaque value", () => {
  const token = "a".repeat(43);
  assert.equal(tokenFromCookie(`theme=dark; webtest_session=${token}`), token);
  assert.equal(tokenFromCookie("webtest_session=sample"), undefined);
  assert.match(sessionCookie(token, true), /; HttpOnly; SameSite=Lax; Secure/u);
  assert.match(sessionCookie("", false), /Max-Age=0/u);
});
