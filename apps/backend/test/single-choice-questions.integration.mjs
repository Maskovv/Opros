import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const { WEBTEST_TEST_ORIGIN: origin, WEBTEST_ADMIN_EMAIL: email, WEBTEST_ADMIN_PASSWORD: password } = process.env;

test("saves and filters a single-choice question", { skip: !origin || !email || !password }, async () => {
  const login = await fetch(new URL("/api/v1/auth/login", origin), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  const headers = { Cookie: login.headers.get("set-cookie").split(";")[0], "Content-Type": "application/json" };
  const request = (path, method, body) => fetch(new URL(`/api/v1/admin/questions${path}`, origin),
    { method, headers, ...(body && { body: JSON.stringify(body) }) });
  const text = `Формат встречи ${randomUUID()}`;
  const options = [{ id: randomUUID(), label: "Очно" }, { id: randomUUID(), label: "Онлайн" }];
  const draft = { type: "single_choice", text, options };
  const created = await request("", "POST", draft);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const renamed = [{ ...options[1], label: "По видеосвязи" }, options[0]];
  const edited = await request(`/${id}`, "PUT", { ...draft, options: renamed });
  assert.equal(edited.status, 200);
  assert.deepEqual((await edited.json()).options, renamed);
  const list = await request(`?type=single_choice&search=${encodeURIComponent(text)}`, "GET");
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).items.map((item) => item.id), [id]);
});
