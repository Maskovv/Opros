import { expect, test } from "@playwright/test";

test("запрашивает восстановление с согласием и сохраняет возврат из QR", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/login?next=%2Ft%2Fobratnaya-svyaz");
    await page.getByRole("link", { name: "Забыли пароль?" }).click();
    await expect(page.getByRole("heading", { name: "Восстановление пароля" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Назад" })).toHaveAttribute("href", "/login?next=%2Ft%2Fobratnaya-svyaz");
    const email = "unregistered@webtest.example";
    await page.getByLabel("Электронная почта").fill(email);
    await expect(page.getByRole("button", { name: "Отправить код" })).toBeDisabled();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Отправить код" }).click();
    await page.getByLabel("Код из письма").fill("004231");
    await page.getByLabel("Новый пароль", { exact: true }).fill("synthetic-new-password");
    await page.getByLabel("Повторите пароль").fill("synthetic-different-password");
    await page.getByRole("button", { name: "Сменить пароль" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Пароли не совпадают.");
    await page.getByLabel("Повторите пароль").fill("synthetic-new-password");
    await page.getByRole("button", { name: "Сменить пароль" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Код неверный");
    const browserData = await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, document.cookie]));
    for (const value of [email, "004231", "synthetic-new-password"]) expect(browserData).not.toContain(value);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});
