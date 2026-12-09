import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { registerFixture } from "./registration-fixture.mjs";

const origin = process.env.WEBTEST_TEST_ORIGIN;
const version = process.env.CONSENT_VERSION;
const database = process.env.WEBTEST_TEST_DATABASE_URL;

void test("only a newly verified registration receives an email verification record", { skip: !origin || !version || !database }, async () => {
  const email = `verification-record-${randomUUID()}@webtest.example`;
  const password = "synthetic-registration-password";
  const result = await registerFixture(origin, { email, password, consentVersion: version });
  assert.equal(result.status, 201);
  const { user } = await result.json();
  const pool = new pg.Pool({ connectionString: database });
  try {
    const { rows } = await pool.query(
      "SELECT email, verified_at FROM account_email_verification WHERE account_id = $1", [user.id],
    );
    assert.equal(rows[0]?.email, email);
    assert.ok(rows[0].verified_at instanceof Date);
    const admin = await pool.query(
      "SELECT verified.account_id FROM account_email_verification verified JOIN account ON account.id = verified.account_id WHERE account.role = 'admin'",
    );
    assert.equal(admin.rowCount, 0);
  } finally { await pool.end(); }
});
