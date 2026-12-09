import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, role: "admin" | "user" = "admin") {
  await page.goto("/login");
  await page.getByLabel("Электронная почта").fill(`${role}@webtest.example`);
  await page.getByLabel("Пароль", { exact: true }).fill(`demo-${role}-2026`);
  await page.getByRole("button", { name: "Войти", exact: true }).click();
  await expect(page).toHaveURL(role === "admin" ? /\/admin\/events$/u : /\/me$/u);
}

test("виды диаграмм соответствуют вопросам, облако показывается последним", async ({ page, baseURL }) => {
  test.slow();
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error("Fullscreen unavailable in test"));
  });
  await login(page);
  await page.getByRole("link", { name: "Тесты", exact: true }).click();
  await page.getByRole("link", { name: "Демо-результаты" }).click();
  await expect(page.getByText("Вымышленные данные для проверки показа.")).toBeVisible();
  const first = page.getByRole("region", { name: "Блок 1", exact: true });
  const second = page.getByRole("region", { name: "Блок 2", exact: true });
  const kind = first.getByLabel("Вид диаграммы");
  await expect(kind.getByRole("option")).toHaveText(["Горизонтальные столбцы", "Таблеточки", "Зонт"]);
  const secondKind = second.getByLabel("Вид диаграммы");
  await expect(secondKind.getByRole("option")).toHaveText(["Кольцевая", "Горизонтальные столбцы", "Составной столбец"]);
  for (const [value, name] of [
    ["sunburst", "Зонт"], ["bars", "Горизонтальные столбцы"], ["pills", "Таблеточки"],
  ]) {
    await kind.selectOption(value);
    await expect(first.getByRole("figure")).toContainText(name);
    await expect(secondKind).toHaveValue("donut");
  }
  await secondKind.selectOption("stacked");
  await expect(second.getByRole("figure")).toContainText("Составной столбец");
  await first.getByRole("button", { name: "Показать как таблицу" }).click();
  await expect(first.getByRole("row", { name: /^4 6 37%?$/u })).toBeVisible();
  const shares = await first.getByRole("table").locator("tbody tr td:last-child").allTextContents();
  expect(shares.reduce((sum, value) => sum + Number.parseInt(value, 10), 0)).toBe(100);
  await first.getByRole("button", { name: "Показать диаграмму" }).click();
  await kind.selectOption("sunburst");
  await first.getByLabel("Вопрос").selectOption("open");
  await expect(kind).toHaveCount(0);
  await expect(first.getByRole("figure")).toContainText("Горизонтальные столбцы");
  await expect(first.getByText("Без ответа")).toBeVisible();
  await first.getByLabel("Вопрос").selectOption("rating");
  await kind.selectOption("sunburst");

  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme as "light" | "dark" });
      await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
  const present = page.getByRole("button", { name: "Режим показа" });
  await present.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Блок 1" })).toBeFocused();
  await expect(dialog.getByRole("figure")).toContainText("Зонт");
  expect((await dialog.boundingBox())?.width).toBe(page.viewportSize()?.width);
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("heading", { name: "Блок 2" })).toBeFocused();
  await expect(dialog.getByRole("figure")).toContainText("Составной столбец");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("heading", { name: "Облако слов" })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Далее" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Показать как таблицу" })).toHaveCount(0);
  const cloud = dialog.getByRole("list", { name: "Облако слов" });
  await expect(cloud.getByRole("listitem")).toHaveCount(7);
  const frequent = cloud.getByText("практика", { exact: true });
  const rare = cloud.getByText("знакомства", { exact: true });
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(frequent).toBeVisible();
      await expect(rare).toBeVisible();
      expect(await frequent.evaluate((word) => parseFloat(getComputedStyle(word).fontSize)))
        .toBeGreaterThan(await rare.evaluate((word) => parseFloat(getComputedStyle(word).fontSize)));
      await expect.poll(() => cloud.evaluate((list) => {
        const cloudBox = list.getBoundingClientRect();
        const cx = cloudBox.x + cloudBox.width / 2;
        const cy = cloudBox.y + cloudBox.height / 2;
        const words = Array.from(list.children);
        const rotations = words.map((word) => new DOMMatrixReadOnly(getComputedStyle(word).transform));
        if (rotations[0].b !== 0 || !rotations.some(({ b }) => b === -1)) return false;
        const boxes = words.map((word) => word.getBoundingClientRect());
        const radii = boxes.map((word) => Math.hypot(word.x + word.width / 2 - cx, word.y + word.height / 2 - cy));
        return radii[0] < 1 && radii.every((radius, index) => !index || radius + 1 >= radii[index - 1])
          && boxes.every((box, index) => boxes.slice(0, index).every((other) =>
            box.right <= other.left || box.left >= other.right || box.bottom <= other.top || box.top >= other.bottom));
      })).toBe(true);
      expect(await dialog.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(present).toBeFocused();
  expect(requests.filter((url) => new URL(url).origin !== new URL(baseURL!).origin)).toEqual([]);
});

test("результаты проведённого теста обновляются на дедлайне и скрывают коды в показе", async ({ page }) => {
  test.slow();
  page.setDefaultTimeout(10_000);
  await page.clock.install();
  await login(page);
  await page.getByRole("link", { name: "Тесты", exact: true }).click();
  await page.getByRole("button", { name: "Создать тест" }).click();
  await page.getByLabel("Название теста").fill("Оценка встречи");
  await page.getByRole("button", { name: "Добавить блок" }).click();
  const block = page.getByRole("region", { name: "Блок 1", exact: true });
  await block.getByRole("button", { name: "Выбрать из банка" }).click();
  await block.getByRole("button", { name: "Добавить вопрос «Оцените удобство расписания занятий»", exact: true }).click();
  await block.getByRole("button", { name: "Закрыть выбор вопросов" }).click();
  await page.getByLabel("Показать облако слов в конце теста").check();
  const prompt = "Какими словами вы опишете встречу?";
  await page.getByLabel("Вопрос для облака слов").fill(prompt);
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/tests\/[a-f0-9-]+$/u);
  const editorUrl = page.url();

  await page.getByRole("link", { name: "Результаты", exact: true }).click();
  await expect(page.getByText("Тест ещё не запускали.")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(editorUrl);
  await page.getByRole("button", { name: "Начать тест", exact: true }).click();
  await page.getByRole("button", { name: "Старт", exact: true }).click();
  await page.getByRole("timer").waitFor();
  await page.getByRole("link", { name: "Открыть тест", exact: true }).click();
  const join = page.getByRole("button", { name: "Перейти к вопросам" });
  await expect(join).toBeDisabled();
  const consent = page.getByRole("checkbox", { name: /Я даю согласие/u });
  await consent.press("Space");
  await expect(consent).toBeChecked();
  await join.click();
  await page.getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: "Далее", exact: true }).click();
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  await page.getByLabel("Слово 1", { exact: true }).fill("Практика");
  await page.getByRole("button", { name: "Добавить слово", exact: true }).click();
  await page.getByLabel("Слово 2", { exact: true }).fill("практика");
  await page.getByRole("button", { name: "Отправить ответы" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Слова должны быть разными. Введите каждое слово только один раз.");
  await page.getByLabel("Слово 2", { exact: true }).fill("Вдохновение");
  await page.getByRole("button", { name: "Отправить ответы" }).click();
  await expect(page.getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(editorUrl);
  await page.getByRole("link", { name: "Результаты", exact: true }).click();
  await expect(page.getByText("Результаты появятся после окончания теста.")).toBeVisible();
  await page.clock.fastForward(301_000);
  await expect(page.getByText("Отправок: 1")).toBeVisible();
  const code = await page.getByRole("region", { name: "Коды участников" }).getByRole("cell").first().innerText();
  expect(code).toMatch(/^R-[A-HJKMNP-Z2-9]{6}$/u);
  await page.getByRole("button", { name: "Режим показа" }).click();
  const dialog = page.getByRole("dialog");
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  }
  await expect(dialog).not.toContainText(code);
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog.getByText("практика", { exact: true })).toBeVisible();
  await expect(dialog.getByText("вдохновение", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Выйти из показа" }).click();
  await expect(dialog).not.toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(editorUrl);
  await page.getByRole("button", { name: "Начать тест", exact: true }).click();
  await page.getByRole("button", { name: "Старт", exact: true }).click();
  await page.getByRole("timer").waitFor();
  await page.getByRole("button", { name: "Выйти из показа" }).click();
  await page.getByRole("link", { name: "Результаты", exact: true }).click();
  await expect(page.getByRole("region", { name: "Коды участников" })).toHaveCount(0);
  await expect(page.getByText("Результаты появятся после окончания теста.")).toBeVisible();
  await page.clock.fastForward(301_000);
  await expect(page.getByText("Ответов пока нет.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Коды участников" })).toHaveCount(0);
  await page.getByRole("button", { name: "Режим показа" }).click();
  await expect(page.getByRole("dialog").getByText("Ответов пока нет.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Далее" }).click();
  await expect(page.getByRole("dialog").getByText("Для облака пока нет данных.")).toBeVisible();
});

test("гость не видит страницу результатов", async ({ page }) => {
  await page.goto("/admin/tests/demo-results/results");
  await expect(page).toHaveURL(/\/login$/u);
  await expect(page.getByText("Вымышленные данные для проверки показа.")).toHaveCount(0);
});
