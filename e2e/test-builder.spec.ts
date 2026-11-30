import { expect, test, type Page } from "@playwright/test";

const topics = "Какие темы вы хотели бы разобрать на следующей встрече?";
const schedule = "Оцените удобство расписания занятий";
const group = "Удобно ли вам работать в группе?";

async function login(page: Page, role: "admin" | "user" = "admin") {
  await page.goto("/login");
  await page.getByLabel("Электронная почта").fill(`${role}@webtest.example`);
  await page.getByLabel("Пароль", { exact: true }).fill(`demo-${role}-2026`);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(role === "admin" ? /\/admin\/events$/ : /\/me$/);
}

async function openNewTest(page: Page) {
  await login(page);
  await page.getByRole("link", { name: "Тесты", exact: true }).click();
  await page.getByRole("button", { name: "Создать тест" }).click();
}

async function navigateWithinApp(page: Page, path: string) {
  await page.evaluate((href) => {
    const appWindow = window as Window & { next?: { router?: { push: (url: string) => void } } };
    if (!appWindow.next?.router) throw new Error("Next.js client router is unavailable");
    appWindow.next.router.push(href);
  }, path);
}

async function addQuestions(page: Page, block: number, ...questions: string[]) {
  const section = page.getByRole("region", { name: `Блок ${block}`, exact: true });
  await section.getByRole("button", { name: "Выбрать из банка" }).click();
  for (const question of questions) {
    const button = section.getByRole("button", { name: `Добавить вопрос «${question}»`, exact: true });
    await button.click();
    await expect(button).toBeDisabled();
  }
  await section.getByRole("button", { name: "Закрыть выбор вопросов" }).click();
}

test("администратор собирает тест, сохраняет порядок и открывает тест снова", async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await openNewTest(page);
  await page.getByLabel("Название теста").fill("Обратная связь после занятия");
  await page.getByLabel("Длительность в минутах").fill("10");
  await page.getByRole("button", { name: "Добавить блок" }).click();
  await page.getByRole("button", { name: "Добавить блок" }).click();
  await addQuestions(page, 1, topics, schedule);
  await addQuestions(page, 2, group);

  const first = page.getByRole("region", { name: "Блок 1", exact: true });
  const second = page.getByRole("region", { name: "Блок 2", exact: true });
  await expect(first.getByRole("button", { name: "Блок 1 — выше" })).toBeDisabled();
  await expect(second.getByRole("button", { name: "Блок 2 — ниже" })).toBeDisabled();
  const move = first.getByRole("button", { name: `${schedule} — выше`, exact: true });
  await move.focus();
  await move.press("Enter");
  await expect(first.locator("ol > li").first()).toContainText(schedule);
  await first.locator("header + .admin-actions [draggable=true]").dragTo(second.getByRole("heading"));
  await expect(first.locator("ol > li").first()).toContainText(group);
  await expect(second.locator("ol > li").first()).toContainText(schedule);

  await second.getByRole("button", { name: "Удалить блок" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Блок 2");
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(second.locator("ol > li")).toHaveCount(2);

  await page.getByLabel("Показать облако слов в конце теста").check();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/tests\/[a-f0-9-]+$/);
  await page.getByRole("link", { name: "К тестам" }).click();
  await page.getByRole("link", { name: "Обратная связь после занятия" }).click();
  await expect(page.getByLabel("Название теста")).toHaveValue("Обратная связь после занятия");
  await expect(page.getByLabel("Длительность в минутах")).toHaveValue("10");
  await expect(page.getByLabel("Показать облако слов в конце теста")).toBeChecked();
  await expect(first.locator("ol > li").first()).toContainText(group);
  await expect(second.locator("ol > li").nth(0)).toContainText(schedule);
  await expect(second.locator("ol > li").nth(1)).toContainText(topics);

  await page.getByLabel("Название теста").fill("Обратная связь о практикуме");
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Тест сохранён." })).toBeVisible();
  await page.getByLabel("Название теста").fill("Несохранённое название");
  await page.getByRole("link", { name: "К тестам" }).click();
  await page.getByRole("link", { name: "Обратная связь о практикуме" }).click();
  await expect(page.getByLabel("Название теста")).toHaveValue("Обратная связь о практикуме");
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(second.getByRole("button", { name: `${topics} — выше`, exact: true })).toBeVisible();
  }
  await navigateWithinApp(page, "/admin/tests/%66oo");
  await expect(page.getByText("Тест не найден. Вернитесь к списку тестов.")).toBeVisible();
  expect(requests.filter((url) => url.startsWith("http") && new URL(url).origin !== baseURL)).toEqual([]);
  expect(requests.filter((url) => new URL(url).pathname.startsWith("/api/admin/tests"))).toEqual([]);
});

test("пустой поиск и ошибка сохранения оставляют черновик для повтора", async ({ page }) => {
  const title = "Оценка практикума";
  await page.addInitScript((fixtureTitle) => {
    const clone = globalThis.structuredClone;
    let refused = false;
    globalThis.structuredClone = (value, options) => {
      if (!refused && value && typeof value === "object" && "title" in value &&
          value.title === fixtureTitle && "blocks" in value && Array.isArray(value.blocks)) {
        refused = true;
        throw new Error("Simulated one-time mock store failure");
      }
      return clone(value, options);
    };
  }, title);
  await openNewTest(page);
  await page.getByLabel("Название теста").fill(title);
  await page.getByRole("button", { name: "Добавить блок" }).click();
  const block = page.getByRole("region", { name: "Блок 1", exact: true });
  await block.getByRole("button", { name: "Выбрать из банка" }).click();
  await block.getByRole("searchbox", { name: "Поиск" }).fill("Запрос без совпадений");
  await expect(block.getByText("Вопросов по этим условиям нет.")).toBeVisible();
  await block.getByRole("searchbox", { name: "Поиск" }).clear();
  await block.getByRole("combobox", { name: "Тип вопроса" }).selectOption("rating");
  await block.getByRole("button", { name: `Добавить вопрос «${schedule}»`, exact: true }).click();
  const search = block.getByRole("searchbox", { name: "Поиск" });
  await search.press("Enter");
  await expect(block.getByRole("button", { name: "Закрыть выбор вопросов" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Не удалось сохранить тест." })).toHaveCount(0);
  await block.getByRole("button", { name: "Закрыть выбор вопросов" }).click();

  const save = page.getByRole("button", { name: "Сохранить", exact: true });
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "Не удалось сохранить тест." })).toBeVisible();
  await expect(page.getByLabel("Название теста")).toHaveValue(title);
  await expect(block.locator("ol > li").first()).toContainText(schedule);
  await save.click();
  await expect(page).toHaveURL(/\/admin\/tests\/[a-f0-9-]+$/);
  await expect(page.getByLabel("Название теста")).toHaveValue(title);
  await expect(block.locator("ol > li").first()).toContainText(schedule);
});

test("конструктор закрыт для анонимного посетителя и обычного пользователя", async ({ page }) => {
  await page.goto("/admin/tests");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Создать тест" })).toHaveCount(0);
  await login(page, "user");
  await Promise.all([page.waitForURL("**/admin/tests"), navigateWithinApp(page, "/admin/tests")]);
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.getByRole("button", { name: "Создать тест" })).toHaveCount(0);
});
