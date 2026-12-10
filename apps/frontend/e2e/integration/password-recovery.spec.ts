import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("recovery survives reload, revokes the old session and returns to the QR route", async ({ browser, baseURL }) => {
  test.slow();
  const consentVersion = process.env.NEXT_PUBLIC_CONSENT_VERSION;
  expect(consentVersion).toBeTruthy();
  const previous = await browser.newContext({ baseURL });
  const participant = await browser.newContext({ baseURL, viewport: { width: 360, height: 800 } });
  const email = `recovery-${randomUUID()}@webtest.example`;
  const oldPassword = "synthetic-previous-pass";
  const newPassword = "synthetic-recovered-pass";
  const join = `/t/${randomUUID()}`;
  try {
    const start = await previous.request.post("/api/auth/registration/start", {
      data: { email, consent: true, consentVersion },
    });
    expect(start.status()).toBe(202);
    const created = await previous.request.post("/api/auth/register", { data: { code: "004219", password: oldPassword } });
    expect(created.status()).toBe(201);
    const account = (await created.json()).user;
    const sentAt = Date.now();
    const page = await participant.newPage();
    await page.goto(`/login?${new URLSearchParams({ next: join })}`);
    await page.getByRole("link", { name: "Забыли пароль?" }).click();
    await expect(page).toHaveURL(/\/recover-password\?/u);
    await expect(page.getByRole("heading", { name: "Восстановление пароля" })).toBeVisible();
    const recoveryEmail = page.getByLabel("Электронная почта");
    await recoveryEmail.fill(email);
    await page.getByRole("checkbox").check();
    // The test uses real request throttling across registration and recovery.
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, sentAt + 61_000 - Date.now())));
    await expect(recoveryEmail).toHaveValue(email);
    const requested = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/api/auth/password-recovery/start");
    await page.getByRole("button", { name: "Отправить код" }).click();
    expect((await requested).status()).toBe(202);
    await expect(page.getByLabel("Код из письма")).toBeVisible();
    await page.reload();
    await page.getByLabel("Код из письма").fill("004231");
    await page.getByLabel("Новый пароль", { exact: true }).fill(newPassword);
    await page.getByLabel("Повторите пароль").fill(newPassword);
    await page.getByRole("button", { name: "Сменить пароль" }).click();
    await expect(page.getByRole("heading", { name: "Пароль изменён" })).toBeVisible();
    expect((await previous.request.get("/api/auth/me")).status()).toBe(401);
    expect((await participant.request.get("/api/auth/me")).status()).toBe(401);
    await page.getByRole("link", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?/u);
    await expect(page.getByRole("heading", { name: "Вход", exact: true })).toBeVisible();
    await page.getByLabel("Электронная почта").fill(email);
    await page.getByLabel("Пароль", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    await expect(page).toHaveURL(new URL(join, baseURL).href);
    expect(await (await participant.request.get("/api/auth/me")).json()).toEqual({ user: account });
  } finally {
    await participant.close();
    await previous.close();
  }
});
