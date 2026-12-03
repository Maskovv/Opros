import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { TestAttempt } from "../../src/types/test-flow";
import type { SavedTest, TestDraft } from "../../src/types/test-builder";

test("QR, separate consent, shared run, retries and role restrictions", async ({ browser, baseURL }) => {
  const adminEmail = process.env.WEBTEST_ADMIN_EMAIL;
  const adminPassword = process.env.WEBTEST_ADMIN_PASSWORD;
  const consentVersion = process.env.NEXT_PUBLIC_CONSENT_VERSION;
  if (!adminEmail || !adminPassword || !consentVersion) {
    throw new Error("Set WEBTEST_ADMIN_EMAIL, WEBTEST_ADMIN_PASSWORD and NEXT_PUBLIC_CONSENT_VERSION");
  }
  const organizer = await browser.newContext({ baseURL });
  const participant = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 } });
  try {
    const admin = await organizer.newPage();
    const phone = await participant.newPage();
    const login = await organizer.request.post("/api/auth/login", { data: { email: adminEmail, password: adminPassword } });
    expect(login.status()).toBe(200);
    expect((await organizer.cookies()).some(({ httpOnly }) => httpOnly)).toBe(true);

    const question = { id: randomUUID(), type: "open" as const, text: "Что запомнилось на встрече?" };
    const draft: TestDraft = {
      title: `Обратная связь о встрече ${randomUUID().slice(0, 8)}`,
      durationMinutes: 5, showWordCloud: true,
      blocks: [{ id: randomUUID(), questions: [question] }],
    };
    const create = await organizer.request.post("/api/admin/tests", { data: draft });
    expect(create.status()).toBe(201);
    const { id } = await create.json() as SavedTest;
    await admin.goto(`/admin/tests/${id}`);
    await admin.getByRole("button", { name: "Начать тест" }).click();
    const presentation = admin.getByRole("dialog");
    await expect(presentation.getByRole("img", { name: "QR-ссылка на тест" })).toBeVisible();
    const link = await presentation.getByRole("link", { name: "Открыть тест" }).getAttribute("href");
    expect(link).toBe(`/t/${id}`);

    await phone.goto(link!);
    await phone.getByRole("link", { name: "Войти для прохождения" }).click();
    await phone.getByRole("link", { name: "Создать аккаунт" }).click();
    const email = `integration-${randomUUID()}@webtest.example`;
    const emailField = phone.getByLabel("Электронная почта");
    const passwordField = phone.getByLabel("Пароль", { exact: true });
    await emailField.fill(email);
    await passwordField.fill("integration-only");
    await phone.getByRole("checkbox").check();
    await expect(emailField).toHaveValue(email);
    await expect(passwordField).toHaveValue("integration-only");
    await phone.getByRole("button", { name: "Создать аккаунт" }).click();
    await expect(phone).toHaveURL(new URL(link!, baseURL).href);
    await expect(phone.getByText("Ждём старта от ведущего.")).toBeVisible();
    expect((await participant.request.get("/api/admin/tests")).status()).toBe(403);

    const startedResponse = admin.waitForResponse((response) =>
      response.url().endsWith(`/api/admin/tests/${id}/runs`) && response.request().method() === "POST");
    await presentation.getByRole("button", { name: "Старт", exact: true }).click();
    const started = await (await startedResponse).json() as TestAttempt["run"];
    await expect(presentation.getByRole("timer")).toBeVisible();
    const waitingPreview = await participant.request.get(`/api/tests/${id}/run`);
    expect(await waitingPreview.json()).toMatchObject({ id: started.id, deadlineMs: started.deadlineMs, test: { blocks: [] } });
    await expect(phone.getByRole("textbox", { name: question.text })).toHaveCount(0);
    const enter = phone.getByRole("button", { name: "Перейти к вопросам" });
    await expect(enter).toBeDisabled();
    await expect(phone.getByRole("checkbox")).not.toBeChecked();
    await phone.getByRole("checkbox").check();

    const attempted = phone.waitForResponse((response) =>
      response.url().endsWith(`/api/tests/runs/${started.id}/attempts`) && response.request().method() === "POST");
    await enter.click();
    const attempt = await (await attempted).json() as TestAttempt;
    expect(attempt.run.deadlineMs).toBe(started.deadlineMs);
    await expect(phone.getByRole("textbox", { name: question.text })).toBeVisible();
    const answer = "Практические примеры";
    await phone.getByRole("textbox", { name: question.text }).fill(answer);
    const submitted = phone.waitForResponse((response) => response.url().endsWith("/api/tests/submissions"));
    await phone.getByRole("button", { name: "Отправить ответы" }).click();
    const response = await submitted;
    expect(response.status()).toBe(204);
    expect((await participant.request.post("/api/tests/submissions", { data: response.request().postDataJSON() })).status()).toBe(204);
    await expect(phone.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();
    await expect(phone.locator("main")).not.toContainText(/R-[A-Z2-9]{6}/u);

    const recent = await (await organizer.request.get("/api/admin/respondents")).json() as { code: string; runId: string }[];
    const entries = recent.filter(({ runId }) => runId === started.id);
    expect(entries).toHaveLength(1);
    await admin.goto("/admin/respondents");
    await admin.getByRole("button", { name: entries[0].code }).click();
    await admin.getByRole("button", { name: "Найти" }).click();
    await expect(admin.getByText(answer, { exact: true })).toBeVisible();

    await phone.goto("/me");
    await expect(phone.getByRole("link", { name: draft.title })).toBeVisible();
    const stored = await phone.evaluate(() => JSON.stringify({ local: localStorage, session: sessionStorage, cookie: document.cookie }));
    expect(stored).not.toContain(answer);
    expect(stored).not.toContain(entries[0].code);
  } finally {
    await participant.close();
    await organizer.close();
  }
});
