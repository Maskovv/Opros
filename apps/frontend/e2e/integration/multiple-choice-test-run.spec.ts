import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";

const prompt = "Какие форматы встречи вам подходят?";
const nextPrompt = "Что взять на встречу?";
const labels = ["Очно", "Дистанционно с записью для участников", "Смешанно"];
const consentVersion = process.env.NEXT_PUBLIC_CONSENT_VERSION;

async function createTest(context: BrowserContext, participationMode: "guest" | "account") {
  const { WEBTEST_ADMIN_EMAIL: email, WEBTEST_ADMIN_PASSWORD: password } = process.env;
  expect((await context.request.post("/api/auth/login", { data: { email, password } })).status()).toBe(200);
  const question = { id: randomUUID(), text: prompt, type: "multiple_choice",
    options: labels.map(label => ({ id: randomUUID(), label })) };
  const data = { title: "Формат практикума", durationMinutes: 3, participationMode, showWordCloud: false,
    blocks: [{ id: randomUUID(), questions: [question] }] };
  const response = await context.request.post("/api/admin/tests", { data });
  expect(response.status()).toBe(201);
  const { id } = await response.json() as { id: string };
  return { id, data, question };
}

test("guest QR keeps multiple choices and uses participant percentages in the report", async ({ browser, baseURL }) => {
  const organizer = await browser.newContext({ baseURL });
  const first = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 }, colorScheme: "dark" });
  const second = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, colorScheme: "light" });
  try {
    const { id, data, question } = await createTest(organizer, "guest");
    const secondBlock = { id: randomUUID(), questions: [{ ...question, id: randomUUID(), text: nextPrompt }] };
    expect((await organizer.request.put(`/api/admin/tests/${id}`, { data: { ...data, blocks: [...data.blocks, secondBlock] } })).status()).toBe(200);
    const host = await organizer.newPage();
    const phone = await first.newPage();
    const desktop = await second.newPage();
    await host.goto(`/admin/tests/${id}/launch`);
    const link = host.getByRole("link", { name: /Открыть тест/u });
    await expect(link).toHaveAttribute("href", `/t/${id}`);
    for (const page of [phone, desktop]) {
      await page.goto(`/t/${id}`);
      await expect(page.getByRole("heading", { name: "Ожидание начала" })).toBeVisible();
    }
    await host.getByRole("button", { name: "Старт", exact: true }).click();
    await expect(host.getByRole("timer")).toBeVisible();
    const changed = { ...data, blocks: [{ ...data.blocks[0], questions: [{
      ...question, type: "single_choice", options: [{ ...question.options[0], label: "Новый вариант" }, ...question.options.slice(1)],
    }] }, secondBlock] };
    expect((await organizer.request.put(`/api/admin/tests/${id}`, { data: changed })).status()).toBe(200);
    for (const page of [phone, desktop]) {
      const group = page.getByRole("group", { name: prompt });
      await expect(group.getByRole("checkbox")).toHaveCount(3);
      await expect(group.getByRole("radio")).toHaveCount(0);
      await expect(group.getByRole("checkbox", { name: "Новый вариант" })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);
    }
    const phoneGroup = phone.getByRole("group", { name: prompt });
    const next = phone.getByRole("button", { name: "Далее", exact: true });
    await next.click();
    await expect(phone.getByText("Выберите хотя бы один вариант.")).toBeVisible();
    await expect(phoneGroup.getByRole("checkbox", { name: labels[0] })).toBeFocused();
    await phone.keyboard.press("Space");
    await phoneGroup.getByText(labels[1], { exact: true }).click();
    await phoneGroup.getByRole("checkbox", { name: labels[2] }).check();
    await expect(phoneGroup.getByRole("checkbox", { checked: true })).toHaveCount(3);
    await phoneGroup.getByRole("checkbox", { name: labels[2] }).uncheck();
    await phoneGroup.getByRole("checkbox", { name: labels[2] }).check();
    await next.click();
    const nextGroup = phone.getByRole("group", { name: nextPrompt });
    await expect(nextGroup).toBeVisible();
    await phone.getByRole("button", { name: "Назад", exact: true }).click();
    await expect(phoneGroup.getByRole("checkbox", { checked: true })).toHaveCount(3);
    await next.click();
    await nextGroup.getByRole("checkbox", { name: labels[0] }).check();
    const sent = phone.waitForResponse(response => response.url().endsWith("/submission") && response.request().method() === "POST");
    await phone.getByRole("button", { name: "Отправить ответы" }).click();
    const accepted = await sent;
    expect(accepted.status()).toBe(204);
    expect((await first.request.post(accepted.url(), { data: accepted.request().postDataJSON() })).status()).toBe(204);
    await desktop.getByRole("checkbox", { name: labels[0] }).check();
    await desktop.getByRole("button", { name: "Далее", exact: true }).click();
    const lastChoice = desktop.getByRole("group", { name: nextPrompt }).getByRole("checkbox", { name: labels[0] });
    await lastChoice.check();
    await lastChoice.uncheck();
    await desktop.getByRole("button", { name: "Отправить ответы" }).click();
    await expect(desktop.getByText("Выберите хотя бы один вариант.")).toBeVisible();
    const autoSent = desktop.waitForResponse(response => response.url().endsWith("/submission") && response.request().method() === "POST");
    await host.getByRole("button", { name: "Завершить тест", exact: true }).click();
    await host.getByRole("dialog", { name: "Завершить тест?" }).getByRole("button", { name: "Завершить тест", exact: true }).click();
    const autoAccepted = await autoSent;
    expect(autoAccepted.status()).toBe(204);
    expect(autoAccepted.request().postDataJSON()).toMatchObject({ reason: "host_finish", answers: [{ blockId: data.blocks[0].id }] });
    expect(autoAccepted.request().postDataJSON().answers).toHaveLength(1);
    for (const page of [phone, desktop]) await expect(page.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();
    const results = await organizer.newPage();
    await results.goto(`/admin/tests/${id}/results`);
    const block = results.getByRole("region", { name: "Блок 1", exact: true });
    await expect(block.getByText("Доля среди ответивших. Можно было выбрать несколько вариантов.")).toBeVisible();
    await block.getByRole("button", { name: "Показать как таблицу" }).click();
    await expect(block.getByRole("row", { name: `${labels[0]} 2 100%` })).toBeVisible();
    await expect(block.getByRole("row", { name: `${labels[1]} 1 50%` })).toBeVisible();
    await expect(block.getByRole("row", { name: `${labels[2]} 1 50%` })).toBeVisible();
    await expect(results.getByRole("region", { name: "Блок 2", exact: true }).getByText("Пропусков: 1")).toBeVisible();
    await expect(results.getByRole("link", { name: "К поиску респондента" })).toHaveCount(0);
    await results.getByRole("button", { name: "Режим показа" }).click();
    const presentation = results.getByRole("dialog");
    await expect(presentation.getByRole("heading", { name: prompt })).toBeVisible();
    await expect(presentation.getByText("2 · 100%")).toBeVisible();
  } finally { await Promise.all([organizer, first, second].map(context => context.close())); }
});

test("the completed report displays all multiple-choice options without submissions", async ({ browser, baseURL }) => {
  const organizer = await browser.newContext({ baseURL });
  try {
    const { id } = await createTest(organizer, "guest");
    const host = await organizer.newPage();
    await host.goto(`/admin/tests/${id}/launch`);
    await host.getByRole("button", { name: "Старт", exact: true }).click();
    await host.getByRole("button", { name: "Завершить тест", exact: true }).click();
    await host.getByRole("dialog", { name: "Завершить тест?" }).getByRole("button", { name: "Завершить тест", exact: true }).click();
    const results = await organizer.newPage();
    await results.goto(`/admin/tests/${id}/results`);
    await expect(results.getByText("Отправок: 0")).toBeVisible();
    await results.getByRole("button", { name: "Показать как таблицу" }).click();
    for (const label of labels) await expect(results.getByRole("row", { name: `${label} 0 0%` })).toBeVisible();
  } finally { await organizer.close(); }
});

test("signed-in participants can submit multiple options and the profile shows their labels", async ({ browser, baseURL }) => {
  const organizer = await browser.newContext({ baseURL });
  const participant = await browser.newContext({ baseURL });
  try {
    const { id } = await createTest(organizer, "account");
    expect((await participant.request.post("/api/auth/registration/start", { data: {
      email: `${randomUUID()}@webtest.example`, consent: true, consentVersion,
    } })).status()).toBe(202);
    expect((await participant.request.post("/api/auth/register", {
      data: { code: "004219", password: "synthetic-integration-password" },
    })).status()).toBe(201);
    const run = await organizer.request.post(`/api/admin/tests/${id}/runs`);
    expect(run.status()).toBe(201);
    const { id: runId } = await run.json() as { id: string };
    const page = await participant.newPage();
    await page.goto(`/t/${id}`);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Перейти к вопросам" }).click();
    await page.getByRole("checkbox", { name: labels[2] }).check();
    await page.getByRole("checkbox", { name: labels[0] }).check();
    await page.getByRole("button", { name: "Отправить ответы" }).click();
    await expect(page.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();
    const recent = await (await organizer.request.get("/api/admin/respondents")).json() as { code: string; runId: string }[];
    const entry = recent.find((item) => item.runId === runId);
    expect(entry).toBeTruthy();
    const profile = await organizer.newPage();
    await profile.goto("/admin/respondents");
    await profile.getByRole("button", { name: entry!.code }).click();
    await profile.getByRole("button", { name: "Найти" }).click();
    await expect(profile.getByText(`${labels[0]} · ${labels[2]}`, { exact: true })).toBeVisible();
  } finally { await Promise.all([organizer, participant].map(context => context.close())); }
});
