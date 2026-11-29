# Этап 2. План публичной регистрации

> После утверждения выполнять через `superpowers:executing-plans`. Проверять поведение через `superpowers:test-driven-development`. Для экрана применять `design-taste-frontend` в рамках `docs/design.md`.

**Цель** — дать респонденту возможность зарегистрироваться на мероприятие по публичной ссылке.

**Спека** — [Публичная регистрация на мероприятие](../specs/2026-11-29-stage-2-event-registration-design.md).

**Стек** — Next.js, TypeScript strict, React Hook Form, Zod, TanStack Query, Vitest, Playwright, npm.

## Границы

- Сначала отдельный PR с контрактом. После его утверждения Ильёй и Ярославом и слияния в `main` работа над клиентом, моками и страницей идёт во второй ветке от обновлённого `main`.
- Папки `src/app/api`, `src/server` и `prisma` вне работ. Существующие локальные изменения проектных документов исключены из коммитов.
- QR перед тестом зафиксирован в `docs/product.md`. Реализация относится к этапу прохождения теста. QR ведёт на `/t/[slug]`, содержит только публичную ссылку и создаётся локально. Требование не вводит общий серверный запуск или экран ожидания.

## 1. Контракт публичной регистрации

**Файлы** — `docs/CONSTANTS.md`, `docs/API_CONTRACT.md`, `src/schemas/registration.ts`, `src/schemas/registration.test.ts`, `src/types/registration.ts`.

- [ ] Описать публичные `GET /api/events/{slug}/registration-form` и `POST /api/events/{slug}/registrations`. Предлагаемый ответ GET — `200 { title, fields }`, поля в порядке массива имеют `key`, `label`, `type` и `required`. Начальные типы — `text`, `email`, `tel`. Подписи содержат обычный текст, ключи уникальны. Значения отправляются в `{ values, consent: true, consentVersion }`. Предлагаемый ответ POST — `201 { registered: true }`. Предлагаемые ошибки — `404 EVENT_NOT_FOUND`, `409 REGISTRATION_CLOSED`, `400 VALIDATION_ERROR`, `400 CONSENT_VERSION_INVALID` и `500 INTERNAL_ERROR`. Поля ошибок используют ключи конфигурации.
- [ ] Сначала написать тесты для порядка и уникальности полей, отказа на неизвестном типе, проверки строки версии и буквального согласия, строковых значений и минимального ответа успеха. Затем добавить схемы `registrationFormSchema`, `eventRegistrationRequestSchema`, `eventRegistrationResponseSchema` и соответствующие выведенные типы `RegistrationForm`, `EventRegistrationRequest`, `EventRegistrationResponse`. Точный формат согласовать в контрактном PR до использования в моках.
- [ ] Запустить `npm run test -- src/schemas/registration.test.ts`, `npm run typecheck` и `git diff --check`. Сохранить отдельным коммитом с пометкой `contract`.

## 2. Минимум пароля при регистрации аккаунта

**Файлы** — `docs/CONSTANTS.md`, `docs/API_CONTRACT.md`, `src/config/limits.ts`, `src/schemas/auth.ts`, `src/schemas/auth.test.ts`, `src/content/auth.ts`.

- [ ] В том же контрактном PR отдельным коммитом описать новый диапазон 8–128. Вход сохраняет требование непустого пароля. Ярослав согласует соответствующее изменение сетевого контракта.
- [ ] Обновить тесты регистрации так, чтобы 8 и 128 символов принимались, а 7 и 129 отклонялись. Подтвердить красный запуск на границе 8, затем вынести границы в `MIN_REGISTRATION_PASSWORD_LENGTH` и `MAX_REGISTRATION_PASSWORD_LENGTH` и использовать их в схеме и русскоязычной подсказке.
- [ ] Запустить `npm run test -- src/schemas/auth.test.ts`, `npm run typecheck` и `git diff --check`. Проверить, что моковая регистрация использует ту же схему и пароль из восьми символов проходит её.
- [ ] Выполнить полные проверки и открыть контрактный PR. Дождаться утверждения контракта и его слияния перед задачей 3.

## 3. Клиент, моки и проверка динамических полей

**Файлы** — `src/api/registrations.ts`, `src/api/registrations.test.ts`, `src/mocks/registrations.ts`, `src/mocks/registrations.test.ts`, `src/components/registration/validate-registration.ts`, `src/components/registration/validate-registration.test.ts`.

- [ ] Через красный и зелёный запуски проверить `getForm(slug): Promise<RegistrationForm>` и `register(slug, input): Promise<EventRegistrationResponse>`, кодирование slug как сегмента, статусы, схемы ответов и безопасные ошибки. Переиспользовать транспорт из `src/api/client.ts`.
- [ ] Реализовать моки с вымышленным открытым мероприятием, закрытой регистрацией и отсутствующим slug. Использовать контракты из `main`, проверить отказ для отсутствующего согласия и неподдерживаемой версии. Данные формы не сохраняются в браузере.
- [ ] Тестами задать обязательность, порядок, пропуск пустого необязательного значения, отказ на неизвестном ключе и проверку форматов по согласованным правилам. Реализовать проверку значений по конфигурации перед отправкой. Запустить тесты каталога и `npm run typecheck`.

## 4. Публичная страница и приёмка

**Файлы** — `src/app/e/[slug]/page.tsx`, `src/components/registration/event-registration-form.tsx`, `src/content/registration.ts`, `src/app/globals.css`, `README.md`, `playwright.config.ts`, `e2e/event-registration.spec.ts`, `package.json`, `package-lock.json`.

- [ ] Собрать страницу и состояния из спеки. Вывести конфигурацию по порядку, использовать общий юридический текст и ссылки, заблокировать отправку при выключенном согласии или недоступной версии. Весь запрос проходит через `src/api`. При успехе очистить значения и показать подтверждение на той же странице.
- [ ] Проверить Playwright-сценарий с вымышленными данными. По публичной ссылке доступны поля и юридические ссылки. Без галочки отправки нет. Неверное поле даёт локальную ошибку. Успешная отправка показывает подтверждение. В браузере дополнительно проверить фокус, 360/768/1280 px, отсутствие стороннего трафика и ПДн в URL, хранилищах и логах.
- [ ] Запустить `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` и `npx playwright test e2e/event-registration.spec.ts`. Проверить diff, провести ревью и открыть PR интерфейса по шаблону.
