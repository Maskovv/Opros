import { expect, test } from "@playwright/test";

test("респондент регистрируется по публичной ссылке с явным согласием", async ({ page, baseURL }) => {
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== new URL(baseURL!).origin) externalRequests.push(request.url());
  });
  await page.goto("/e/city-workshop");
  await expect(page.getByRole("heading", { name: "Регистрация на мероприятие" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Политика обработки персональных данных" })).toHaveAttribute("href", "/privacy?from=%2Fe%2Fcity-workshop");
  await expect(page.getByRole("link", { name: "Согласие на обработку персональных данных" })).toHaveAttribute("href", "/consent?from=%2Fe%2Fcity-workshop");
  const consent = page.getByRole("checkbox");
  const submit = page.getByRole("button", { name: "Зарегистрироваться" });
  await expect(consent).not.toBeChecked();
  await expect(submit).toBeDisabled();

  await page.getByLabel("Имя").fill("Тестовый участник");
  await page.getByLabel("Электронная почта").fill("неверный адрес");
  await page.locator("form").dispatchEvent("submit");
  await expect(page.getByRole("heading", { name: "Вы зарегистрированы" })).toHaveCount(0);

  await consent.check();
  await submit.click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Введите корректный адрес электронной почты.");
  await expect(page.getByLabel("Электронная почта")).toBeFocused();
  await page.getByLabel("Электронная почта").fill("demo@webtest.example");
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }

  await submit.click();
  await expect(page.getByRole("heading", { name: "Вы зарегистрированы" })).toBeVisible();
  await expect(page.getByLabel("Электронная почта")).toHaveCount(0);
  await expect(page).toHaveURL(/\/e\/city-workshop$/u);
  expect(await page.evaluate(() => [Object.keys(localStorage), Object.keys(sessionStorage), document.cookie])).toEqual([[], [], ""]);
  expect(externalRequests).toEqual([]);
});

test("показывает состояние закрытой и неизвестной ссылки", async ({ page }) => {
  await page.goto("/e/closed-workshop");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Регистрация на это мероприятие закрыта.");
  await page.goto("/e/unknown-workshop");
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Мероприятие не найдено. Проверьте ссылку.");
});
