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
    const draft = {
      title: `Обратная связь о встрече ${randomUUID().slice(0, 8)}`,
      durationMinutes: 5, showWordCloud: true,
      wordCloud: { prompt: "Одно слово о встрече" },
      blocks: [{ id: randomUUID(), questions: [question] }],
    } satisfies TestDraft;
    const create = await organizer.request.post("/api/admin/tests", { data: draft });
    expect(create.status()).toBe(201);
    const { id } = await create.json() as SavedTest;
    const editorPath = `/admin/tests/${id}`;
    await admin.goto(editorPath);
    const [presentation] = await Promise.all([
      admin.waitForEvent("popup"),
      admin.getByRole("link", { name: "Начать тест" }).click(),
    ]);
    await expect(presentation).toHaveURL(new URL(`${editorPath}/launch`, baseURL).href);
    await expect(admin).toHaveURL(new URL(editorPath, baseURL).href);
    const qr = presentation.getByRole("img", { name: "QR-ссылка на тест" });
    const exit = presentation.getByRole("button", { name: "Выйти из показа" });
    await expect(qr).toBeVisible();
    for (const width of [360, 768, 1280]) {
      await presentation.setViewportSize({ width, height: 800 });
      const exitPosition = (await exit.boundingBox())!;
      const qrPosition = (await qr.boundingBox())!;
      expect(exitPosition.y + exitPosition.height).toBeLessThan(qrPosition.y);
      expect(exitPosition.x + exitPosition.width).toBeGreaterThan(width / 2);
      expect(await presentation.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    const publicLink = presentation.getByRole("link", { name: "Открыть тест" });
    await expect(publicLink).toHaveAttribute("target", "_blank");
    const link = await publicLink.getAttribute("href");
    expect(link).toBe(`/t/${id}`);

    await phone.goto(link!);
    await phone.getByRole("link", { name: "Войти для прохождения" }).click();
    await phone.getByRole("link", { name: "Создать аккаунт" }).click();
    await expect(phone).toHaveURL(/\/register\?/u);
    await expect(phone.getByRole("heading", { name: "Регистрация", exact: true })).toBeVisible();
    const email = `integration-${randomUUID()}@webtest.example`;
    const emailField = phone.getByLabel("Электронная почта");
    const passwordField = phone.getByLabel("Пароль", { exact: true });
    await emailField.fill(email);
    await phone.getByRole("checkbox").check();
    await expect(emailField).toHaveValue(email);
    await phone.getByRole("button", { name: "Отправить код" }).click();
    const code = phone.getByLabel("Код из письма");
    await expect(code).toBeVisible();
    await phone.reload();
    await passwordField.fill("integration-only");
    await code.fill("000000");
    await phone.getByRole("button", { name: "Создать аккаунт" }).click();
    await expect(phone.getByRole("main").getByRole("alert")).toContainText("Код неверный");
    expect((await participant.request.get("/api/auth/me")).status()).toBe(401);
    await code.fill("004219");
    await expect(passwordField).toHaveValue("integration-only");
    await phone.getByRole("button", { name: "Создать аккаунт" }).click();
    await expect(phone).toHaveURL(new URL(link!, baseURL).href);
    await expect(phone.getByText("Ждём старта от ведущего.")).toBeVisible();
    expect((await participant.request.get("/api/admin/tests")).status()).toBe(403);

    const startedResponse = presentation.waitForResponse((response) =>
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
    await phone.getByRole("button", { name: "Далее" }).click();
    await expect(phone.getByText(draft.wordCloud.prompt)).toBeVisible();
    await phone.getByRole("textbox", { name: "Слово 1" }).fill("практика");
    const finish = presentation.getByRole("button", { name: "Завершить тест", exact: true });
    await finish.click();
    const confirm = presentation.getByRole("dialog", { name: "Завершить тест?" });
    await expect(confirm.getByText(draft.title)).toBeVisible();
    await expect(confirm.getByText(/15 секунд/)).toBeVisible();
    await presentation.keyboard.press("Escape");
    await expect(confirm).not.toBeVisible();
    await expect(finish).toBeFocused();
    await finish.click();
    const submitted = phone.waitForResponse((response) => response.url().endsWith("/api/tests/submissions"));
    const finishResponse = presentation.waitForResponse((res) =>
      res.url().endsWith(`/api/admin/tests/${id}/runs/${started.id}/finish`) && res.request().method() === "POST");
    await confirm.getByRole("button", { name: "Завершить тест" }).click();
    expect((await finishResponse).status()).toBe(200);
    await expect(presentation.getByRole("status")).toContainText("Принимаем заполненные ответы");
    const response = await submitted;
    expect(response.status()).toBe(204);
    expect(response.request().postDataJSON()).toMatchObject({ reason: "host_finish", words: ["практика"] });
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

    await expect(presentation.getByRole("heading", { name: "Облако слов" })).toBeVisible({ timeout: 22_000 });
    await expect(presentation.getByText("практика", { exact: true })).toBeVisible();
    await expect(qr).toHaveCount(0);
    const resultsPath = `**/api/admin/tests/${id}/results`;
    await presentation.route(resultsPath, async (route) => {
      const response = await route.fetch();
      const result = await response.json();
      await route.fulfill({ response, json: { ...result, submitted: 2,
        words: [{ word: "огонь", count: 2 }, ...result.words] } });
    });
    await expect(presentation.getByText("огонь", { exact: true })).toBeVisible();
    await expect(presentation.getByText("Отправок: 2")).toBeVisible();
    expect(await presentation.getByText("огонь", { exact: true }).evaluate((word) => parseFloat(getComputedStyle(word).fontSize)))
      .toBeGreaterThan(await presentation.getByText("практика", { exact: true }).evaluate((word) => parseFloat(getComputedStyle(word).fontSize)));
    await presentation.unroute(resultsPath);
    await presentation.getByRole("button", { name: "Подготовить новый запуск" }).click();
    await expect(qr).toBeVisible();
    const nextLink = await publicLink.getAttribute("href");
    expect(nextLink).toBe(`${link}?after=${started.id}`);
    await phone.goto(nextLink!);
    await expect(phone.getByText("Ждём старта от ведущего.")).toBeVisible();
    await expect(phone.getByText("Тест завершён.")).toHaveCount(0);
    await presentation.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(phone.getByRole("button", { name: "Перейти к вопросам" })).toBeVisible();

  } finally {
    await participant.close();
    await organizer.close();
  }
});
