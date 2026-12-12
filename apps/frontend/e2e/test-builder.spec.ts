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
  await first.locator("header [draggable=true]").dragTo(second.getByRole("heading"));
  await expect(first.locator("ol > li").first()).toContainText(group);
  await expect(second.locator("ol > li").first()).toContainText(schedule);

  await second.getByRole("button", { name: "Удалить блок" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Блок 2");
  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(second.locator("ol > li")).toHaveCount(2);

  await page.getByLabel("Показать облако слов в конце теста").check();
  const cloud = page.getByRole("region", { name: "Облако слов", exact: true });
  const cloudPrompt = cloud.getByLabel("Вопрос для облака слов");
  const save = page.getByRole("button", { name: "Сохранить", exact: true });
  await expect(cloudPrompt).toBeVisible();
  await save.click();
  await expect(cloud.getByText("Введите вопрос для облака слов.")).toBeVisible();
  await cloudPrompt.fill("Какими словами вы опишете занятие?");
  await save.click();
  await expect(page).toHaveURL(/\/admin\/tests\/[a-f0-9-]+$/);
  const savedUrl = page.url();
  const id = new URL(savedUrl).pathname.split("/").at(-1);
  await page.getByRole("button", { name: "Начать тест", exact: true }).click();
  await expect(page.getByRole("img", { name: "QR-ссылка на тест" })).toBeVisible();
  const openSavedTest = page.getByRole("link", { name: "Открыть тест", exact: true });
  await expect(openSavedTest).toHaveAttribute("href", `/t/${id}`);
  await openSavedTest.click();
  await expect(page.getByRole("heading", { name: "Обратная связь после занятия" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(savedUrl);
  await page.getByRole("link", { name: "К тестам" }).click();
  await page.getByRole("link", { name: "Обратная связь после занятия" }).click();
  await expect(page.getByLabel("Название теста")).toHaveValue("Обратная связь после занятия");
  await expect(page.getByLabel("Длительность в минутах")).toHaveValue("10");
  await expect(page.getByLabel("Показать облако слов в конце теста")).toBeChecked();
  await expect(cloudPrompt).toHaveValue("Какими словами вы опишете занятие?");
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

test("новые вопросы появляются в блоке и банке, настройки сохраняются", async ({ page }) => {
  const open = "Что было самым полезным на практикуме?";
  const rating = "Как оцените разбор упражнения?";
  const yesNo = "Хотите повторить упражнение на следующей встрече?";
  const title = "Обратная связь о практикуме";
  await openNewTest(page);
  await page.getByLabel("Название теста").fill(title);
  await page.getByRole("button", { name: "Добавить блок" }).click();
  await addQuestions(page, 1, topics, schedule);
  const block = page.getByRole("region", { name: "Блок 1", exact: true });
  const newQuestion = block.getByRole("button", { name: "Новый вопрос", exact: true });
  const editor = block.getByRole("region", { name: "Новый вопрос", exact: true });
  const question = editor.getByLabel("Вопрос", { exact: true });
  const add = editor.getByRole("button", { name: "Добавить в блок", exact: true });
  const items = block.locator("ol > li");

  await page.setViewportSize({ width: 360, height: 900 });
  await newQuestion.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(newQuestion).toBeFocused();
  expect(await newQuestion.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  await newQuestion.press("Enter");
  await newQuestion.press("Tab");
  await expect(question).toBeFocused();
  await add.click();
  await expect(editor.getByRole("alert")).toContainText("Введите текст вопроса");
  await expect(question).toBeFocused();
  await question.fill(open);
  await question.press("End");
  await question.press("Enter");
  await expect(question).toHaveValue(open + "\n");
  await expect(page).toHaveURL(/\/admin\/tests$/);
  await expect(items).toHaveCount(2);
  await add.click();
  await expect(items.nth(2)).toContainText(open);
  await expect(newQuestion).toBeFocused();

  await newQuestion.click();
  await question.fill(rating);
  await editor.getByLabel("Тип вопроса").selectOption("rating");
  await editor.getByLabel("Баллов в шкале").selectOption("10");
  await add.click();
  await expect(items.nth(3)).toContainText("Шкала · 10 баллов");

  await newQuestion.click();
  await question.fill(yesNo);
  await editor.getByLabel("Тип вопроса").selectOption("yes_no");
  const explanation = editor.getByRole("checkbox", { name: "Добавить поле «Почему?»" });
  await explanation.check();
  await editor.getByRole("checkbox", { name: "Разрешить вариант «Другое»" }).check();
  await explanation.press("Enter");
  await expect(explanation).toBeChecked();
  await expect(page).toHaveURL(/\/admin\/tests$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await add.click();
  await expect(items.nth(4)).toContainText("Да / Нет · Почему? · Другое");
  await expect(newQuestion).toBeDisabled();
  await expect(block.getByRole("heading", { name: "Блок 1" })).toBeFocused();
  await expect(block.getByRole("button", { name: "Выбрать из банка" })).toBeDisabled();
  await expect(block.getByText("Достигнут предел вопросов в блоке.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/tests\/[a-f0-9-]+$/);
  await page.getByRole("link", { name: "К тестам" }).click();
  await page.getByRole("link", { name: `Открыть редактор теста «${title}»` }).click();
  await expect(items).toHaveCount(5);
  for (const [index, expected] of [topics, schedule, open, rating, yesNo].entries()) {
    await expect(items.nth(index)).toContainText(expected);
  }
  await expect(items.nth(3)).toContainText("Шкала · 10 баллов");
  await expect(items.nth(4)).toContainText("Да / Нет · Почему? · Другое");

  await page.getByText("Разделы админки", { exact: true }).click();
  await page.getByRole("link", { name: "Банк вопросов" }).click();
  await page.getByRole("searchbox", { name: "Поиск" }).fill(rating);
  await expect(page.getByRole("row").filter({ hasText: rating })).toBeVisible();
});

test("отмена не создаёт вопрос, ошибка сохраняет черновик для повтора", async ({ page }) => {
  const cancelled = "Черновик без сохранения";
  const individual = "Оцените понятность задания";
  await openNewTest(page);
  await page.getByRole("button", { name: "Добавить блок" }).click();
  const block = page.getByRole("region", { name: "Блок 1", exact: true });
  const newQuestion = block.getByRole("button", { name: "Новый вопрос", exact: true });
  const editor = block.getByRole("region", { name: "Новый вопрос", exact: true });
  const question = editor.getByLabel("Вопрос", { exact: true });
  const add = editor.getByRole("button", { name: "Добавить в блок", exact: true });
  await newQuestion.click();
  await question.fill(cancelled);
  await editor.getByRole("button", { name: "Отмена", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(newQuestion).toBeFocused();

  await newQuestion.click();
  await question.fill(individual);
  await editor.getByLabel("Тип вопроса").selectOption("rating");
  await editor.getByLabel("Баллов в шкале").selectOption("10");
  await page.evaluate(() => {
    const createId = crypto.randomUUID;
    crypto.randomUUID = () => {
      crypto.randomUUID = createId;
      throw new Error("Simulated question bank failure");
    };
  });
  await add.click();
  await expect(editor.getByRole("alert")).toContainText("Не удалось добавить вопрос.");
  await expect(add).toBeFocused();
  await expect(question).toHaveValue(individual);
  await expect(editor.getByLabel("Баллов в шкале")).toHaveValue("10");
  await add.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(block.locator("ol > li")).toHaveCount(1);
  await expect(block.locator("ol > li").first()).toContainText(individual);

  await page.getByRole("link", { name: "Банк вопросов" }).click();
  await expect(page.getByRole("row").filter({ hasText: individual })).toHaveCount(1);
  await expect(page.getByRole("row").filter({ hasText: cancelled })).toHaveCount(0);
});
test("создаёт вопрос с одним выбором прямо в блоке и находит его в банке", async ({ page }) => {
  const title = "Формат следующей встречи";
  const question = "Как удобнее встретиться?";
  await openNewTest(page);
  await page.getByLabel("Название теста").fill(title);
  await page.getByRole("checkbox", { name: "Участие без аккаунта" }).check();
  await page.getByRole("button", { name: "Добавить блок" }).click();
  const block = page.getByRole("region", { name: "Блок 1", exact: true });
  await block.getByRole("button", { name: "Новый вопрос", exact: true }).click();
  const editor = block.getByRole("region", { name: "Новый вопрос", exact: true });
  await editor.getByLabel("Вопрос", { exact: true }).fill(question);
  await editor.getByLabel("Тип вопроса").selectOption("single_choice");
  await editor.getByRole("textbox", { name: "Вариант 1", exact: true }).fill("Очно");
  await editor.getByRole("textbox", { name: "Вариант 2", exact: true }).fill("Онлайн");
  await editor.getByRole("button", { name: "Переместить вариант 2 выше" }).click();
  await expect(editor.getByRole("textbox", { name: "Вариант 1", exact: true })).toHaveValue("Онлайн");
  await editor.getByRole("button", { name: "Добавить в блок" }).click();
  await expect(block.getByText(question, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Добавить блок" }).click();
  await addQuestions(page, 2, question);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/tests\/[\da-f-]+$/u);
  await expect(page.getByLabel("Название теста")).toHaveValue(title);
  await expect(page.getByRole("checkbox", { name: "Участие без аккаунта" })).toBeChecked();
  await page.getByRole("link", { name: "Банк вопросов" }).click();
  await page.getByLabel("Тип вопроса").selectOption("single_choice");
  await expect(page.getByRole("row").filter({ hasText: question })).toBeVisible();
});
test("переключает несколько ответов прямо в блоке и сохраняет варианты при правке в банке", async ({ page }) => {
  const prompt = "Какие материалы взять на встречу?";
  await openNewTest(page);
  await page.getByLabel("Название теста").fill("Подготовка встречи");
  await page.getByRole("checkbox", { name: "Участие без аккаунта" }).check();
  await page.getByRole("button", { name: "Добавить блок" }).click();
  const block = page.getByRole("region", { name: "Блок 1", exact: true });
  await block.getByRole("button", { name: "Новый вопрос", exact: true }).click();
  const editor = block.getByRole("region", { name: "Новый вопрос", exact: true });
  await editor.getByLabel("Вопрос", { exact: true }).fill(prompt);
  await editor.getByLabel("Тип вопроса").selectOption("single_choice");
  await editor.getByRole("textbox", { name: "Вариант 1", exact: true }).fill("Памятку");
  await editor.getByRole("textbox", { name: "Вариант 2", exact: true }).fill("Блокнот");
  const mode = editor.getByRole("checkbox", { name: "Разрешить выбирать несколько ответов" });
  await expect(mode).not.toBeChecked();
  await mode.check();
  await editor.getByRole("button", { name: "Добавить в блок" }).click();
  await expect(block.getByText(prompt, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/tests\/[\da-f-]+$/u);
  await page.getByRole("link", { name: "Банк вопросов" }).click();
  const filter = page.getByLabel("Тип вопроса");
  await filter.selectOption("multiple_choice");
  const row = page.getByRole("row").filter({ hasText: prompt });
  await row.getByRole("button", { name: "Изменить" }).click();
  const form = page.getByRole("form", { name: "Изменить вопрос" });
  const editMode = form.getByRole("checkbox", { name: "Разрешить выбирать несколько ответов" });
  await expect(editMode).toBeChecked();
  await editMode.uncheck();
  await expect(form.getByRole("textbox", { name: "Вариант 1", exact: true })).toHaveValue("Памятку");
  await expect(form.getByRole("textbox", { name: "Вариант 2", exact: true })).toHaveValue("Блокнот");
  await form.getByRole("button", { name: "Сохранить" }).click();
  await expect(form).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await filter.selectOption("single_choice");
  await expect(row).toBeVisible();
});
