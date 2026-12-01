import { expect, test, type Page } from "@playwright/test";
import decodeQR from "qr/decode.js";

const demo = "/t/obratnaya-svyaz";
const demoTitle = "Обратная связь о встрече";
const openQuestion = "Что вам запомнилось на встрече?";
const answer = "Практические задания";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Электронная почта").fill("admin@webtest.example");
  await page.getByLabel("Пароль", { exact: true }).fill("demo-admin-2026");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/admin\/events$/);
}

async function start(page: Page) {
  await expect(page.getByRole("heading", { name: demoTitle })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  const startButton = page.getByRole("button", { name: "Начать" });
  await expect(startButton).toBeDisabled();
  const consent = page.getByRole("checkbox");
  await expect(consent).not.toBeChecked();
  await consent.focus();
  await consent.press("Space");
  await startButton.press("Enter");
  await expect(page.getByRole("heading", { name: "Блок 1 из 2" })).toBeFocused();
}

async function codeFromReceipt(page: Page) {
  await expect(page).toHaveURL(/\/thanks$/);
  const field = page.getByLabel("Код участника");
  await expect(field).toHaveValue(/^R-[A-HJKMNP-Z2-9]{6}$/);
  return field.inputValue();
}

async function openSearch(page: Page) {
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/tests$/);
  if (await page.locator(".admin-menu").isVisible()) {
    await page.locator(".admin-menu summary").click();
  }
  await page.getByRole("link", { name: "Респонденты" }).click();
  await expect(page.getByRole("heading", { name: "Респонденты" })).toBeVisible();
}

async function openDemoAsAdmin(page: Page) {
  await login(page);
  await page.getByRole("link", { name: "Тесты", exact: true }).click();
  await page.getByText("QR демо-теста", { exact: true }).click();
}

test("QR открывает демо в новом браузере, ответы можно отправить и найти по коду", async ({ page, browser, baseURL }) => {
  const requests: string[] = [];
  const errors: string[] = [];
  const consoleMessages: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => consoleMessages.push(message.text()));
  await openDemoAsAdmin(page);
  const canvas = page.getByRole("img", { name: "QR-ссылка на тест" });
  await expect(canvas).toBeVisible();
  const pixels = await canvas.evaluate((element: HTMLCanvasElement) => {
    const { width, height } = element;
    const context = element.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    return { width, height, data: Array.from(context.getImageData(0, 0, width, height).data) };
  });
  const url = decodeQR({ ...pixels, data: Uint8Array.from(pixels.data) });
  expect(url).toBe(new URL(demo, baseURL).href);
  const mobile = await browser.newContext({ viewport: { width: 360, height: 800 }, colorScheme: "dark" });
  try {
    const phone = await mobile.newPage();
    await phone.goto(url);
    await expect(phone.getByRole("heading", { name: demoTitle })).toBeVisible();
    await phone.goto("/t/unknown");
    await expect(phone.getByText("Тест по этой ссылке недоступен.")).toBeVisible();
    await phone.goto("/admin/respondents");
    await expect(phone).toHaveURL(/\/login(?:\?|$)/);
  } finally {
    await mobile.close();
  }

  await page.getByRole("link", { name: "Открыть демо-тест" }).click();
  await expect(page.getByText("Тестовая версия согласия: mock-v1")).toBeVisible();
  await start(page);
  await page.getByRole("button", { name: "Далее" }).click();
  await expect(page.getByLabel(openQuestion)).toBeFocused();
  await expect(page.getByText("Ответьте на вопрос.")).toHaveCount(2);
  await page.getByLabel(openQuestion).fill(answer);
  const score = page.getByRole("button", { name: "5", exact: true });
  await score.click();
  await expect(score).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("😁", { exact: true })).toBeVisible();

  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const theme of ["light", "dark"]) {
      await page.getByLabel("Тема оформления").selectOption(theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      expect((await score.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await score.hover();
      const selected = await score.evaluate((button) => {
        const style = getComputedStyle(button);
        return { foreground: style.color, background: style.backgroundColor };
      });
      expect(selected.foreground).not.toBe(selected.background);
    }
  }

  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Назад" }).click();
  await expect(page.getByLabel(openQuestion)).toHaveValue(answer);
  await page.getByRole("button", { name: "Далее" }).click();
  await page.getByRole("button", { name: "Другое" }).click();
  await page.getByRole("button", { name: "Отправить ответы" }).click();
  await expect(page.getByText("Укажите свой вариант ответа.")).toBeVisible();
  await expect(page.getByLabel("Ваш вариант ответа")).toBeFocused();
  await page.getByLabel("Ваш вариант ответа").fill("Зависит от темы");
  await page.getByRole("button", { name: "Отправить ответы" }).click();
  const code = await codeFromReceipt(page);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
  await page.getByRole("button", { name: "Скопировать" }).click();
  await expect(page.getByText("Скопируйте выделенный код.")).toBeVisible();
  expect(await page.getByLabel("Код участника").evaluate((input: HTMLInputElement) =>
    input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0))).toBe(code);

  await openSearch(page);
  const searchField = page.getByLabel("Код участника");
  await searchField.fill(code.slice(0, -1));
  const search = page.getByRole("button", { name: "Найти" });
  await search.click();
  await expect(page.getByRole("alert").filter({ hasText: "Введите код участника полностью." })).toBeVisible();
  await searchField.fill(code === "R-AAAAAA" ? "R-BBBBBB" : "R-AAAAAA");
  await search.click();
  await expect(page.getByText("Ответы по этому коду не найдены.")).toBeVisible();
  await searchField.fill(` ${code.toLowerCase()} `);
  await search.click();
  await expect(page.getByRole("heading", { name: demoTitle })).toBeVisible();
  await expect(page.getByText(answer, { exact: true })).toBeVisible();
  await expect(page.getByText("Другое · Зависит от темы", { exact: true })).toBeVisible();
  const browserStorage = await page.evaluate(() => ({
    local: { ...localStorage }, session: { ...sessionStorage }, cookies: document.cookie,
  }));
  expect(JSON.stringify(browserStorage)).not.toContain(code);
  expect(JSON.stringify(browserStorage)).not.toContain(answer);
  const origin = new URL(baseURL!).origin;
  expect(requests.every((request) => new URL(request).origin === origin)).toBe(true);
  expect(requests.some((request) => request.includes(code) || request.includes(encodeURIComponent(answer)))).toBe(false);
  expect(consoleMessages.join("\n")).not.toContain(code);
  expect(consoleMessages.join("\n")).not.toContain(answer);
  expect(errors).toEqual([]);
  await page.goto("/thanks");
  await expect(page.getByText("Код появится после отправки ответов.")).toBeVisible();
  await expect(page.getByLabel("Код участника")).toHaveCount(0);
});

test("таймер отправляет заполненную часть, после ошибки можно повторить", async ({ page }) => {
  await openDemoAsAdmin(page);
  await page.getByRole("link", { name: "Открыть демо-тест" }).click();
  await page.clock.install();
  await start(page);
  await page.getByLabel(openQuestion).fill(answer);
  const currentTime = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(currentTime + 1000);
  await page.clock.setSystemTime(currentTime + 301_000);
  await page.getByLabel(openQuestion).fill("Запоздалое изменение");
  await page.evaluate(() => {
    const original = crypto.getRandomValues;
    crypto.getRandomValues = () => {
      crypto.getRandomValues = original;
      throw new Error("Тестовый сбой");
    };
  });
  await page.clock.runFor(300);
  await expect(page.getByRole("alert").filter({ hasText: "Не удалось отправить ответы. Повторите отправку." })).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("0:00");
  await page.getByRole("button", { name: "Повторить" }).click();
  const code = await codeFromReceipt(page);
  await openSearch(page);
  await page.getByLabel("Код участника").fill(code);
  await page.getByRole("button", { name: "Найти" }).click();
  await expect(page.getByText(answer, { exact: true })).toBeVisible();
  await expect(page.getByText("Без ответа", { exact: true })).toHaveCount(2);
});
