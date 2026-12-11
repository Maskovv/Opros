import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("two phones use the same QR without signing in and see only their own nicknames", async ({ browser, baseURL }) => {
  const email = process.env.WEBTEST_ADMIN_EMAIL;
  const password = process.env.WEBTEST_ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Missing test admin credentials");
  const organizer = await browser.newContext({ baseURL });
  const phones = await Promise.all([0, 1].map(() => browser.newContext({ baseURL, viewport: { width: 360, height: 800 } })));
  const backgroundPhone = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 } });
  try {
    expect((await organizer.request.post("/api/auth/login", { data: { email, password } })).status()).toBe(200);
    const created = await organizer.request.post("/api/admin/tests", { data: {
      title: "Гостевой опрос", durationMinutes: 3, showWordCloud: false, participationMode: "guest",
      blocks: [{ id: randomUUID(), questions: [
        { id: randomUUID(), type: "yes_no", text: "Продолжим?", allowOther: false, allowExplanation: false },
      ] }],
    } });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const presentation = await organizer.newPage();
    await presentation.goto(`/admin/tests/${id}/launch`);
    const qrLink = presentation.getByRole("link", { name: /Открыть тест/u });
    await expect(qrLink).toHaveAttribute("href", `/t/${id}`);
    const pages = await Promise.all(phones.map((phone) => phone.newPage()));
    await pages[1].addInitScript(() => {
      const localNow = Date.now.bind(Date);
      Date.now = () => localNow() + 150_000;
    });
    await Promise.all(pages.map((page) => page.goto(`/t/${id}`)));
    await Promise.all(pages.map((page) => expect(page.getByRole("heading", { name: "Ожидание начала" })).toBeVisible()));
    await expect(pages[0].getByRole("link", { name: "Войти для прохождения" })).toHaveCount(0);
    await pages[0].getByLabel("Ник по желанию").selectOption("Маяк");

    const startResponse = presentation.waitForResponse((response) =>
      response.url().endsWith(`/api/admin/tests/${id}/runs`) && response.request().method() === "POST");
    await presentation.getByRole("button", { name: "Старт", exact: true }).click();
    const started = await startResponse;
    expect(started.status()).toBe(201);
    const { id: runId, deadlineMs } = await started.json();
    await presentation.reload();
    await expect(presentation.getByRole("timer")).toBeVisible();
    const phoneTimer = pages[1].getByRole("timer");
    await expect(phoneTimer).toHaveText(/Осталось [23]:\d{2}/u);
    const clocks = await Promise.all([presentation.getByRole("timer"), phoneTimer].map(async (timer) => {
      const [, minutes, seconds] = (await timer.textContent())?.match(/(\d+):(\d{2})/u) ?? [];
      return Number(minutes) * 60 + Number(seconds);
    }));
    expect(Math.abs(clocks[0] - clocks[1])).toBeLessThanOrEqual(2);
    for (const [index, page] of pages.entries()) {
      await expect(page.getByRole("group", { name: "Продолжим?" })).toBeVisible();
      await expect(page.getByText("Маяк", { exact: true })).toHaveCount(index === 0 ? 1 : 0);
      await page.getByRole("button", { name: index === 0 ? "Да" : "Нет", exact: true }).click();
    }
    const backgroundPage = await backgroundPhone.newPage();
    const phaseRoute = `**/api/tests/${id}/guest/run`;
    await backgroundPage.route(phaseRoute, (route) =>
      route.fulfill({ json: { status: "active", runId, deadlineMs } }));
    await backgroundPage.goto(`/t/${id}`);
    await expect(backgroundPage.getByRole("group", { name: "Продолжим?" })).toBeVisible();
    const requests = pages.map((page) => page.waitForRequest((request) => request.url().endsWith("/submission")));
    await presentation.getByRole("button", { name: "Завершить тест", exact: true }).click();
    await presentation.getByRole("dialog", { name: "Завершить тест?" })
      .getByRole("button", { name: "Завершить тест", exact: true }).click();
    for (const request of await Promise.all(requests)) {
      expect(Object.keys(request.postDataJSON()).sort()).toEqual(["answers", "reason"]);
      expect(request.postData()).not.toContain("Маяк");
    }
    await Promise.all(pages.map((page) => expect(page.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible()));
    await expect.poll(async () => {
      const response = await organizer.request.get(`/api/admin/tests/${id}/results`);
      return (await response.json()).submitted;
    }, { timeout: 15_000 }).toBe(2);
    const response = await organizer.request.get(`/api/admin/tests/${id}/results`);
    expect(await response.json()).toMatchObject({ status: "finished", codes: [], words: [], participationMode: "guest" });
    await backgroundPage.unroute(phaseRoute);
    await expect(backgroundPage.getByRole("status")).toHaveText("Тест завершён.");
    await expect(backgroundPage.getByRole("group", { name: "Продолжим?" })).toHaveCount(0);
    const report = await organizer.newPage();
    await report.goto(`/admin/tests/${id}/results`);
    await expect(report.getByText("Отправок: 2", { exact: true })).toBeVisible();
    await expect(report.getByRole("heading", { name: "Коды участников" })).toHaveCount(0);
    await expect(report.getByRole("link", { name: "К поиску респондента" })).toHaveCount(0);
    await pages[0].goto(`/t/${id}?after=${runId}`);
    await expect(pages[0].getByRole("heading", { name: "Ожидание начала" })).toBeVisible();
    await expect(pages[0].getByLabel("Ник по желанию")).toHaveValue("");
  } finally {
    await Promise.all([organizer, ...phones, backgroundPhone].map((context) => context.close()));
  }
});
