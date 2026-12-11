import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";

const questionText = "Какой формат встречи вам удобнее?";
const options = ["Очно", "Онлайн", "Смешанно"].map((label) => ({ id: randomUUID(), label }));

async function loginAdmin(context: BrowserContext) {
  const { WEBTEST_ADMIN_EMAIL: email, WEBTEST_ADMIN_PASSWORD: password } = process.env;
  expect((await context.request.post("/api/auth/login", { data: { email, password } })).status()).toBe(200);
}

function draft(participationMode: "guest" | "account") {
  const blocks = [{
    id: randomUUID(),
    questions: [{ id: randomUUID(), type: "single_choice", text: questionText, options }],
  }];
  return { title: "Формат встречи", durationMinutes: 3, showWordCloud: false, participationMode, blocks };
}

async function createTest(context: BrowserContext, data: ReturnType<typeof draft>) {
  const created = await context.request.post("/api/admin/tests", { data });
  expect(created.status()).toBe(201);
  return (await created.json()).id as string;
}

test("guest QR counts only the last choice and explains skipped answers", async ({ browser, baseURL }) => {
  const organizer = await browser.newContext({ baseURL });
  const phoneLight = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 }, colorScheme: "light" });
  const phoneDark = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 }, colorScheme: "dark" });
  try {
    await loginAdmin(organizer);
    const data = draft("guest");
    data.blocks.push({
      id: randomUUID(),
      questions: [{ id: randomUUID(), type: "single_choice", text: "Когда удобно?", options }],
    });
    const id = await createTest(organizer, data);
    const presentation = await organizer.newPage();
    const first = await phoneLight.newPage();
    const second = await phoneDark.newPage();
    await presentation.goto(`/admin/tests/${id}/launch`);
    const qr = presentation.getByRole("link", { name: /Открыть тест/u });
    await expect(qr).toHaveAttribute("href", `/t/${id}`);
    for (const phone of [first, second]) {
      await phone.goto(`/t/${id}`);
      await expect(phone.getByRole("heading", { name: "Ожидание начала" })).toBeVisible();
      await expect(phone.getByRole("radio")).toHaveCount(0);
    }

    await presentation.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(presentation.getByRole("timer")).toBeVisible();
    const updated = { ...data, blocks: data.blocks.map((block, index) => index ? block : {
      ...block, questions: [{ ...block.questions[0], options: [{ ...options[2], label: "Новый вариант" }, options[1], options[0]] }],
    }) };
    expect((await organizer.request.put(`/api/admin/tests/${id}`, { data: updated })).status()).toBe(200);

    for (const phone of [first, second]) {
      const group = phone.getByRole("group", { name: questionText });
      await expect(group.getByRole("radio")).toHaveCount(3);
      await expect(group.getByRole("radio", { checked: true })).toHaveCount(0);
      await expect(group.getByRole("radio", { name: "Новый вариант" })).toHaveCount(0);
      expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    }
    const firstOptions = first.getByRole("group", { name: questionText });
    await firstOptions.getByRole("radio", { name: "Очно" }).focus();
    await first.keyboard.press("Space");
    await first.keyboard.press("ArrowRight");
    await expect(firstOptions.getByRole("radio", { name: "Онлайн" })).toBeChecked();
    await expect(firstOptions.getByRole("radio", { name: "Очно" })).not.toBeChecked();
    await first.getByRole("button", { name: "Далее" }).click();
    await expect(first.getByRole("group", { name: "Когда удобно?" })).toBeVisible();
    await first.getByRole("button", { name: "Назад" }).click();
    await expect(firstOptions.getByRole("radio", { name: "Онлайн" })).toBeChecked();
    await second.getByRole("radio", { name: "Очно" }).check();

    const responses = [first, second].map((phone) => phone.waitForResponse((response) =>
      response.url().endsWith("/submission") && response.request().method() === "POST"));
    await presentation.getByRole("button", { name: "Завершить тест", exact: true }).click();
    await presentation.getByRole("dialog", { name: "Завершить тест?" })
      .getByRole("button", { name: "Завершить тест", exact: true }).click();
    const accepted = await Promise.all(responses);
    expect(accepted.map((response) => response.status())).toEqual([204, 204]);
    const retry = accepted[0].request();
    expect((await phoneLight.request.post(retry.url(), { data: retry.postDataJSON() })).status()).toBe(204);
    await expect(first.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();
    await expect(second.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();

    let report;
    await expect.poll(async () => {
      report = await (await organizer.request.get(`/api/admin/tests/${id}/results`)).json();
      return report.status;
    }, { timeout: 15_000 }).toBe("finished");
    expect(report).toMatchObject({
      participationMode: "guest", submitted: 2, codes: [], blocks: [
        { questions: [{ skipped: 0, categories: [
          { key: options[0].id, label: "Очно", count: 1, percent: 50 },
          { key: options[1].id, label: "Онлайн", count: 1, percent: 50 },
          { key: options[2].id, label: "Смешанно", count: 0, percent: 0 },
        ] }] },
        { questions: [{ skipped: 2 }] },
      ],
    });
    const result = await organizer.newPage();
    await result.goto(`/admin/tests/${id}/results`);
    await expect(result.getByText("Смешанно", { exact: true }).first()).toBeVisible();
    const firstBlock = result.getByRole("region", { name: "Блок 1", exact: true });
    await expect(firstBlock.getByRole("figure")).toContainText("Горизонтальные столбцы");
    await firstBlock.getByRole("button", { name: "Показать как таблицу" }).click();
    await expect(firstBlock.getByRole("row", { name: "Смешанно 0 0%" })).toBeVisible();
    await expect(result.getByRole("link", { name: "К поиску респондента" })).toHaveCount(0);
  } finally {
    await Promise.all([organizer, phoneLight, phoneDark].map((context) => context.close()));
  }
});

test("account submission shows the selected label in the respondent profile", async ({ browser, baseURL }) => {
  const organizer = await browser.newContext({ baseURL });
  const participant = await browser.newContext({ baseURL });
  try {
    await loginAdmin(organizer);
    const version = process.env.NEXT_PUBLIC_CONSENT_VERSION;
    expect((await participant.request.post("/api/auth/registration/start", { data: {
      email: `${randomUUID()}@webtest.example`, consent: true, consentVersion: version,
    } })).status()).toBe(202);
    expect((await participant.request.post("/api/auth/register", {
      data: { code: "004219", password: "synthetic-integration-password" },
    })).status()).toBe(201);
    const id = await createTest(organizer, draft("account"));
    const started = await organizer.request.post(`/api/admin/tests/${id}/runs`);
    expect(started.status()).toBe(201);
    const run = await started.json();
    const phone = await participant.newPage();
    await phone.goto(`/t/${id}`);
    const enter = phone.getByRole("button", { name: "Перейти к вопросам" });
    await expect(enter).toBeDisabled();
    await phone.getByRole("checkbox").check();
    await enter.click();
    await phone.getByRole("radio", { name: "Смешанно" }).check();
    await phone.getByRole("button", { name: "Отправить ответы" }).click();
    await expect(phone.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();

    const recent = await (await organizer.request.get("/api/admin/respondents")).json() as { code: string; runId: string }[];
    const entry = recent.find(({ runId }) => runId === run.id);
    expect(entry).toBeTruthy();
    const profile = await organizer.newPage();
    await profile.goto("/admin/respondents");
    await profile.getByRole("button", { name: entry!.code }).click();
    await profile.getByRole("button", { name: "Найти" }).click();
    await expect(profile.getByText("Смешанно", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([organizer, participant].map((context) => context.close()));
  }
});
