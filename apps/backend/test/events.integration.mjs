import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const origin = new URL(
  process.env.WEBTEST_TEST_ORIGIN ?? "http://127.0.0.1:3335",
);
const consentVersion = process.env.CONSENT_VERSION;

function request(path, { json, multipart, cookie, ...options } = {}) {
  return fetch(new URL(`/api/v1${path}`, origin), {
    redirect: "error",
    ...options,
    body: multipart ?? (json ? JSON.stringify(json) : undefined),
    headers: {
      ...(json && { "Content-Type": "application/json" }),
      ...(cookie && { Cookie: cookie }),
    },
  });
}

async function adminCookie() {
  const { WEBTEST_ADMIN_EMAIL: email, WEBTEST_ADMIN_PASSWORD: password } =
    process.env;
  assert.ok(email && password, "integration admin is configured");
  const response = await request("/auth/login", {
    method: "POST",
    json: { email, password },
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  return cookie.split(";")[0];
}

async function errorCode(response, status, code) {
  assert.equal(response.status, status);
  assert.equal((await response.json()).error.code, code);
}

function xmlSheet(data) {
  return strFromU8(unzipSync(data)["xl/worksheets/sheet1.xml"]);
}

test("event form versions, public registration and XLSX history use PostgreSQL", async () => {
  assert.ok(consentVersion);
  const key = randomUUID();
  const slug = `event-${key}`;
  const title = `Учебное мероприятие ${key}`;
  await errorCode(await request("/admin/events"), 401, "UNAUTHORIZED");
  const cookie = await adminCookie();
  const created = await request("/admin/events", {
    method: "POST",
    cookie,
    json: { title, slug },
  });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("cache-control"), "no-store");
  const event = await created.json();
  assert.deepEqual(event, {
    id: event.id,
    title,
    slug,
    registrationStatus: "closed",
  });
  const adminPath = `/admin/events/${event.id}`;
  const publicPath = `/events/${slug}`;
  const formPath = `${adminPath}/form`;
  const exportPath = `${adminPath}/registrations/export`;

  await errorCode(
    await request("/admin/events", {
      method: "POST",
      cookie,
      json: { title, slug },
    }),
    409,
    "SLUG_ALREADY_EXISTS",
  );
  const otherEvent = await request("/admin/events", {
    method: "POST",
    cookie,
    json: { title, slug: `other-${slug}` },
  });
  assert.equal(otherEvent.status, 201);
  await errorCode(
    await request(`/admin/events/${(await otherEvent.json()).id}`, {
      method: "PATCH",
      cookie,
      json: { slug },
    }),
    409,
    "SLUG_ALREADY_EXISTS",
  );
  await errorCode(
    await request(adminPath, {
      method: "PATCH",
      cookie,
      json: { registrationStatus: "open" },
    }),
    409,
    "FORM_REQUIRED",
  );

  const blank = await (await request(formPath, { cookie })).json();
  assert.deepEqual(blank.fields, []);
  const fields = [
    { key: "comment", label: "Комментарий", type: "text", required: true },
  ];
  const attempts = await Promise.all([
    request(formPath, { method: "PUT", cookie, json: { ...blank, fields } }),
    request(formPath, { method: "PUT", cookie, json: { ...blank, fields } }),
  ]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
  const saved = await attempts.find(({ status }) => status === 200).json();
  await errorCode(
    attempts.find(({ status }) => status === 409),
    409,
    "FORM_VERSION_CONFLICT",
  );
  assert.notEqual(saved.version, blank.version);
  const open = await request(adminPath, {
    method: "PATCH",
    cookie,
    json: { registrationStatus: "open" },
  });
  assert.equal(open.status, 200);
  assert.equal((await open.json()).registrationStatus, "open");
  const list = await request(
    `/admin/events?registrationStatus=open&search=${encodeURIComponent(title.toUpperCase())}`,
    { cookie },
  );
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), {
    items: [{ ...event, registrationStatus: "open" }],
    total: 1,
    page: 1,
    pageSize: 20,
  });
  assert.deepEqual(
    await (await request(`${publicPath}/registration-form`)).json(),
    { title, fields },
  );

  const emptyExport = await request(exportPath, { cookie });
  assert.equal(emptyExport.status, 200);
  assert.doesNotMatch(
    xmlSheet(new Uint8Array(await emptyExport.arrayBuffer())),
    /<row>.+<row>/u,
  );
  const values = { comment: "=A1<&>" };
  await errorCode(
    await request(`${publicPath}/registrations`, {
      method: "POST",
      json: { values, consent: false, consentVersion },
    }),
    400,
    "VALIDATION_ERROR",
  );
  await errorCode(
    await request(`${publicPath}/registrations`, {
      method: "POST",
      json: { values, consent: true, consentVersion: `${consentVersion}-old` },
    }),
    400,
    "CONSENT_VERSION_INVALID",
  );
  const registered = await request(`${publicPath}/registrations`, {
    method: "POST",
    json: { values, consent: true, consentVersion },
  });
  assert.equal(registered.status, 201);
  assert.deepEqual(await registered.json(), { registered: true });

  await errorCode(
    await request(`${formPath}?version=${blank.version}`, {
      method: "DELETE",
      cookie,
    }),
    409,
    "FORM_VERSION_CONFLICT",
  );
  assert.equal((await request(`${publicPath}/registration-form`)).status, 200);
  const removed = await request(`${formPath}?version=${saved.version}`, {
    method: "DELETE",
    cookie,
  });
  assert.equal(removed.status, 200);
  const reset = await removed.json();
  assert.deepEqual(reset.fields, []);
  assert.notEqual(reset.version, saved.version);
  await errorCode(
    await request(`${publicPath}/registration-form`),
    409,
    "REGISTRATION_CLOSED",
  );

  const exported = await request(exportPath, { cookie });
  assert.equal(exported.status, 200);
  assert.equal(exported.headers.get("cache-control"), "no-store");
  assert.equal(
    exported.headers.get("content-type"),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  assert.match(
    exported.headers.get("content-disposition"),
    /attachment; filename="registrations\.xlsx"/u,
  );
  const sheet = xmlSheet(new Uint8Array(await exported.arrayBuffer()));
  assert.match(sheet, /Комментарий/u);
  assert.match(sheet, /R-[A-Z2-9]{6}/u);
  assert.match(
    sheet,
    /t="inlineStr"><is><t xml:space="preserve">=A1&lt;&amp;&gt;/u,
  );
  assert.doesNotMatch(sheet, /<f>/u);
});

function questionFile(
  contents,
  mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
) {
  const form = new FormData();
  form.set(
    "file",
    new Blob([new Uint8Array(contents)], { type: mime }),
    "questions",
  );
  return form;
}

test("question preview leaves bank unchanged and confirmation saves only the validated set", async () => {
  const cookie = await adminCookie();
  const key = randomUUID();
  const text = `Что запомнилось на встрече [${key}]?`;
  const ratingText = `Оцените встречу по шкале от 1 до 5 [${key}].`;
  const doc = zipSync({
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        `<w:p><w:r><w:t>${text}</w:t></w:r></w:p><w:p><w:r><w:t>${ratingText}</w:t></w:r></w:p>` +
        "</w:body></w:document>",
    ),
  });
  const base = "/admin/questions";
  const listPath = `${base}?search=${key.toUpperCase()}`;
  const previewPath = `${base}/import/preview`;
  const confirmPath = `${base}/import/confirm`;
  const preview = await request(previewPath, {
    method: "POST",
    cookie,
    multipart: questionFile(doc),
  });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("cache-control"), "no-store");
  const previewed = await preview.json();
  const questions = [
    { type: "open", text },
    { type: "rating", text: ratingText, scale: 5 },
  ];
  assert.deepEqual(previewed, {
    items: questions.map((question) => ({ status: "ready", question })),
  });
  assert.deepEqual(
    (await (await request(listPath, { cookie })).json()).items,
    [],
  );

  await errorCode(
    await request(confirmPath, {
      method: "POST",
      cookie,
      json: { questions: [questions[0], { ...questions[1], scale: 7 }] },
    }),
    400,
    "VALIDATION_ERROR",
  );
  assert.deepEqual(
    (await (await request(listPath, { cookie })).json()).items,
    [],
  );

  const imported = await request(confirmPath, {
    method: "POST",
    cookie,
    json: { questions },
  });
  assert.equal(imported.status, 201);
  const { items } = await imported.json();
  assert.deepEqual(
    items.map(({ id, ...question }) => question),
    questions,
  );
  const page = await (
    await request(`${listPath}&type=rating&pageSize=1`, { cookie })
  ).json();
  assert.deepEqual(page, { items: [items[1]], total: 1, page: 1, pageSize: 1 });
  const updated = await request(`${base}/${items[0].id}`, {
    method: "PUT",
    cookie,
    json: { type: "yes_no", text, allowExplanation: true, allowOther: false },
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).type, "yes_no");

  await errorCode(
    await request(previewPath, {
      method: "POST",
      cookie,
      multipart: questionFile(new Uint8Array(10_485_761), "application/pdf"),
    }),
    413,
    "FILE_TOO_LARGE",
  );
  await errorCode(
    await request(previewPath, {
      method: "POST",
      cookie,
      multipart: questionFile(new Uint8Array(10_485_760), "application/pdf"),
    }),
    422,
    "DOCUMENT_UNREADABLE",
  );
});
