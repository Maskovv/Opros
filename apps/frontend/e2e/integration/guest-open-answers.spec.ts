import { expect, test } from "@playwright/test";

test("guest open answers stay in the completed admin report and out of the presentation", async ({ browser, baseURL }) => {
  const organizer = await browser.newContext({ baseURL });
  const phones = await Promise.all((["light", "dark"] as const).map((colorScheme) =>
    browser.newContext({ baseURL, colorScheme, viewport: { width: 360, height: 800 } })));
  const question = "Какая часть встречи была полезна?";
  const answers = ["Разбор примеров\nи вопросы", "<b>Работа в группах</b>"];
  try {
    const { WEBTEST_ADMIN_EMAIL: email, WEBTEST_ADMIN_PASSWORD: password } = process.env;
    expect((await organizer.request.post("/api/auth/login", { data: { email, password } })).status()).toBe(200);
    const admin = await organizer.newPage();
    await admin.goto("/admin/tests");
    await admin.getByRole("button", { name: "Создать тест" }).click();
    await admin.getByLabel("Название теста").fill("Открытые ответы по QR");
    await admin.getByRole("checkbox", { name: "Участие без аккаунта" }).check();
    await admin.getByRole("button", { name: "Добавить блок" }).click();
    await admin.getByRole("button", { name: "Новый вопрос", exact: true }).click();
    await admin.getByLabel("Вопрос", { exact: true }).fill(question);
    await admin.getByRole("button", { name: "Добавить в блок" }).click();
    await admin.getByRole("button", { name: "Сохранить", exact: true }).click();
    await expect(admin).toHaveURL(/\/admin\/tests\/[\da-f-]+$/u);
    const editorPath = new URL(admin.url()).pathname;
    const id = editorPath.split("/").at(-1);
    expect(id).toBeTruthy();

    const presentation = await organizer.newPage();
    await presentation.goto(`${editorPath}/launch`);
    const qr = presentation.getByRole("link", { name: /Открыть тест/u });
    await expect(qr).toHaveAttribute("href", `/t/${id}`);
    const participants = await Promise.all(phones.map((phone) => phone.newPage()));
    for (const phone of participants) {
      await phone.goto(`/t/${id}`);
      await expect(phone.getByRole("heading", { name: "Ожидание начала" })).toBeVisible();
      await expect(phone.getByRole("textbox", { name: question })).toHaveCount(0);
    }

    await presentation.getByRole("button", { name: "Старт", exact: true }).click();
    for (const [index, phone] of participants.entries()) {
      const field = phone.getByRole("textbox", { name: question });
      await expect(field).toBeVisible();
      await expect(field).toHaveAccessibleDescription("До 100 символов. Не указывайте имена, контакты и другие личные данные.");
      await expect(field).toHaveAttribute("maxlength", "100");
      await field.fill(answers[index]);
      expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    }
    await participants[0].getByRole("button", { name: "Отправить ответы" }).click();
    await expect(participants[0].getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();

    const submitted = participants[1].waitForResponse((response) =>
      response.url().endsWith("/submission") && response.request().method() === "POST");
    await presentation.getByRole("button", { name: "Завершить тест", exact: true }).click();
    await presentation.getByRole("dialog", { name: "Завершить тест?" })
      .getByRole("button", { name: "Завершить тест", exact: true }).click();
    const receipt = await submitted;
    expect(receipt.status()).toBe(204);
    expect(receipt.request().postDataJSON().reason).toBe("host_finish");
    await expect(participants[1].getByRole("heading", { name: "Спасибо за ответы" })).toBeVisible();

    await admin.goto(`${editorPath}/results`);
    await expect(admin.getByText("Отправок: 2", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(admin.getByText(answers[1], { exact: true })).toHaveCount(0);
    await admin.getByRole("button", { name: "Показать ответы" }).click();
    const texts = admin.getByRole("region", { name: "Текстовые ответы" });
    await expect(texts.getByRole("listitem")).toHaveCount(2);
    await expect(texts).toContainText("Разбор примеров");
    await expect(texts.getByText(answers[1], { exact: true })).toBeVisible();
    await expect(texts.locator("b")).toHaveCount(0);

    await admin.getByRole("button", { name: "Режим показа" }).click();
    const deck = admin.getByRole("dialog");
    await expect(deck).toContainText(question);
    await expect(deck).not.toContainText("Разбор примеров");
    await expect(deck).not.toContainText(answers[1]);
  } finally {
    await Promise.all([organizer, ...phones].map((context) => context.close()));
  }
});
