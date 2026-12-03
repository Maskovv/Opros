import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, role: "admin" | "user" = "admin") {
  await page.goto("/login");
  await page.getByLabel("Электронная почта").fill(`${role}@webtest.example`);
  await page.getByLabel("Пароль", { exact: true }).fill(`demo-${role}-2026`);
  await page.getByRole("button", { name: "Войти" }).click();
  await page.waitForURL(role === "admin" ? "**/admin/events" : "**/me");
}

test("администратор создаёт мероприятие и публикует порядок полей", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Создать мероприятие" }).click();
  await page.getByLabel("Название", { exact: true }).fill("Тестовая встреча");
  await page.getByLabel("Адрес в ссылке").fill("admin-test-event");
  await page.getByRole("button", { name: "Сохранить" }).click();
  const row = page.getByRole("row").filter({ hasText: "Тестовая встреча" });
  await expect(row).toContainText("Закрыта");
  const actions = row.getByRole("cell").nth(1);
  await expect(actions.getByRole("link").first()).toHaveText("Настроить форму");
  await expect(actions.getByRole("button").first()).toHaveText("Изменить");
  const formLink = row.getByRole("link", { name: "Настроить форму" });
  await expect(formLink).toHaveCSS("text-decoration-line", "none");
  await expect(formLink).toHaveCSS("border-top-width", "1px");
  await formLink.click();
  await expect(page.getByRole("heading", { name: "Форма регистрации" })).toBeVisible();
  await page.getByRole("button", { name: "Добавить поле" }).click();
  await page.getByRole("button", { name: "Добавить поле" }).click();
  await page.getByLabel("Подпись поля").nth(0).fill("Имя");
  await page.getByLabel("Подпись поля").nth(1).fill("Электронная почта");
  await page.getByLabel("Тип поля").nth(1).selectOption("email");
  await page.getByLabel("Обязательное поле").nth(1).check();
  await page.getByRole("button", { name: "Выше", exact: true }).nth(1).click();
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Форма сохранена.")).toBeVisible();
  const back = page.getByRole("link", { name: "К мероприятиям" });
  await expect(back).toHaveCSS("text-decoration-line", "none");
  await expect(back).toHaveCSS("border-top-width", "1px");
  await back.click();
  await row.getByRole("button", { name: "Открыть регистрацию" }).click();
  await expect(row).toContainText("Открыта");
  const downloadPromise = page.waitForEvent("download");
  await row.getByRole("button", { name: "Скачать таблицу" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("Регистрации.xlsx");
  await row.getByRole("link", { name: "Публичная форма" }).click();
  const inputs = page.locator("main .field input");
  await expect(inputs.nth(0)).toHaveAttribute("type", "email");
  await expect(inputs.nth(0)).toHaveAttribute("required", "");
  await expect(inputs.nth(1)).toHaveAttribute("type", "text");
  await page.getByRole("link", { name: "Политика обработки персональных данных" }).click();
  await expect(page.getByRole("heading", { name: "Политика обработки персональных данных" })).toBeVisible();
  await page.getByRole("link", { name: "Назад" }).click();
  await expect(page).toHaveURL(/\/e\/admin-test-event\?preview=events$/u);
  await page.getByRole("link", { name: "К мероприятиям" }).click();
  await expect(page).toHaveURL(/\/admin\/events$/u);
});

test("банк сохраняет только подтверждённые вопросы", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 360, height: 900 });
  await page.getByText("Разделы админки", { exact: true }).click();
  await page.getByRole("link", { name: "Банк вопросов" }).click();
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.getByRole("button", { name: "Добавить вопрос" }).click();
  await page.getByLabel("Вопрос", { exact: true }).fill("Какой вопрос добавить вручную?");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "Какой вопрос добавить вручную?" })).toBeVisible();
  await page.getByRole("link", { name: "Импортировать документ" }).click();
  const file = { name: "demo.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: Buffer.from("Demo fixture") };
  async function preview() {
    await page.getByLabel("Документ DOCX или PDF").setInputFiles(file);
    await page.getByRole("button", { name: "Распознать вопросы" }).click();
    await expect(page.getByRole("heading", { name: "Предпросмотр вопросов" })).toBeVisible();
  }
  await preview();
  await expect(page.getByRole("button", { name: "Сохранить в банк" })).toBeDisabled();
  await page.getByRole("button", { name: "Отменить импорт" }).click();
  await page.getByRole("link", { name: "К банку вопросов" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Что вам запомнилось на встрече?" })).toHaveCount(0);
  await page.getByRole("link", { name: "Импортировать документ" }).click();
  await preview();
  await page.getByRole("textbox", { name: "Вопрос", exact: true }).first().fill("Что запомнилось на семинаре?");
  await page.locator(".import-row").filter({ hasText: "Требует проверки" }).getByRole("button", { name: "Исключить" }).click();
  await page.getByRole("button", { name: "Сохранить в банк" }).click();
  await expect(page.getByText("В банк добавлено вопросов: 2.")).toBeVisible();
  await page.getByRole("link", { name: "К банку вопросов" }).click();
  await expect(page.getByRole("row").filter({ hasText: "Что запомнилось на семинаре?" })).toBeVisible();
});

test("удаление формы требует подтверждения и закрывает публичную регистрацию", async ({ page }) => {
  await signIn(page);
  const row = page.getByRole("row").filter({ hasText: "Городские мастерские" });
  await row.getByRole("link", { name: "Настроить форму" }).click();
  const deleteForm = page.getByRole("button", { name: "Удалить форму" });
  await deleteForm.click();
  const confirm = page.getByRole("group", { name: /Удалить форму\?/u });
  await confirm.getByRole("button", { name: "Отмена" }).click();
  await expect(page.getByLabel("Подпись поля").first()).toBeVisible();
  await deleteForm.click();
  await confirm.getByRole("button", { name: "Удалить форму" }).click();
  await expect(page.getByText("Форма удалена. Регистрация закрыта.")).toBeVisible();
  await expect(page.getByLabel("Подпись поля")).toHaveCount(0);
  await page.getByRole("link", { name: "К мероприятиям" }).click();
  await expect(row).toContainText("Закрыта");
  await row.getByRole("link", { name: "Публичная форма" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Регистрация на это мероприятие закрыта.");
  await page.getByRole("link", { name: "К мероприятиям" }).click();
  await expect(row).toBeVisible();
});

test("прямой вход в админку после сброса моковой сессии требует авторизации", async ({ page }) => {
  await signIn(page, "user");
  await page.goto("/admin/questions");
  await page.waitForURL("**/login");
  await expect(page.getByRole("heading", { name: "Вход" })).toBeVisible();
});
