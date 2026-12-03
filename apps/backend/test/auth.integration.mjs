import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

const origin = new URL(process.env.WEBTEST_TEST_ORIGIN ?? 'http://127.0.0.1:3335');
const version = process.env.CONSENT_VERSION;

function request(path, { body, cookie, ...options } = {}) {
  return fetch(new URL(`/api/v1${path}`, origin), {
    redirect: 'error',
    ...options,
    ...(body && { body: JSON.stringify(body) }),
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(cookie && { Cookie: cookie }),
    },
  });
}

test('real registration, role, logout and login through Nest API', async () => {
  assert.ok(version);
  const credentials = { email: `${randomUUID()}@webtest.example`, password: 'synthetic-test-password' };
  const registration = { ...credentials, consent: true, consentVersion: version };
  const missingConsent = await request('/auth/register', { method: 'POST', body: { ...registration, consent: false } });
  assert.equal(missingConsent.status, 400);
  const created = await request('/auth/register', { method: 'POST', body: registration });
  assert.equal(created.status, 201);
  const fullCookie = created.headers.get('set-cookie');
  assert.ok(fullCookie?.includes('HttpOnly'));
  const cookie = fullCookie.split(';')[0];
  const record = await created.json();
  assert.deepEqual(Object.keys(record), ['user']);
  assert.equal(record.user.role, 'user');
  const me = await request('/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.deepEqual(await me.json(), record);
  const logout = await request('/auth/logout', { method: 'POST', cookie });
  assert.equal(logout.status, 204);
  assert.equal(await logout.text(), '');
  assert.equal((await request('/auth/me', { cookie })).status, 401);
  const loggedIn = await request('/auth/login', { method: 'POST', body: credentials });
  assert.equal(loggedIn.status, 200);
  assert.deepEqual(await loggedIn.json(), record);
});
