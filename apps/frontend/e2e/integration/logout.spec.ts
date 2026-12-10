import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

for (const role of ["user", "admin"] as const) {
  test(`logout works after signing in again as ${role} without reloading`, async ({ page }) => {
    let email = process.env.WEBTEST_ADMIN_EMAIL;
    let password = process.env.WEBTEST_ADMIN_PASSWORD;
    if (role === "user") {
      email = `logout-${randomUUID()}@webtest.example`;
      password = "synthetic-logout-pass";
      const start = await page.request.post("/api/auth/registration/start", {
        data: { email, consent: true, consentVersion: process.env.NEXT_PUBLIC_CONSENT_VERSION },
      });
      expect(start.status()).toBe(202);
      expect((await page.request.post("/api/auth/register", {
        data: { code: "004219", password },
      })).status()).toBe(201);
      expect((await page.request.post("/api/auth/logout")).status()).toBe(204);
    }
    if (!email || !password) throw new Error("Missing test admin credentials");

    await page.goto("/login");
    for (let visit = 0; visit < 2; visit += 1) {
      await page.getByLabel("Электронная почта").fill(email);
      await page.getByLabel("Пароль", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Войти", exact: true }).click();
      await expect(page).toHaveURL(role === "user" ? /\/me$/u : /\/admin\/events$/u);
      const logout = page.getByRole("button", { name: "Выйти", exact: true });
      await expect(logout).toBeEnabled();
      await logout.click();
      await expect(page).toHaveURL(/\/login$/u);
      expect((await page.request.get("/api/auth/me")).status()).toBe(401);
    }
  });
}
