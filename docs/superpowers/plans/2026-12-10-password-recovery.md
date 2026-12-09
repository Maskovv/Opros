# Восстановление пароля по коду — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Явно отклонять регистрацию занятого адреса и восстанавливать пароль подтверждённому участнику по коду из письма.

**Architecture:** Существующие регистрации, восстановление пароля и подтверждение адреса из кабинета имеют отдельные маршруты, временные ключи и назначение кода. Все три сценария используют одну политику лимитов, PostgreSQL и SMTP Рег.ру. Next.js обращается к API того же origin и сохраняет разрешённый путь теста при переходах.

**Tech Stack:** Next.js, TypeScript, TanStack Query, Zod, NestJS CQRS, PostgreSQL, Prisma, node-pg-migrate, Nodemailer, Vitest, Playwright.

**Spec:** [Восстановление пароля по коду из письма](../specs/2026-12-10-password-recovery-design.md)

## Ограничения

- Код состоит из шести цифр, включая ведущие нули. Он действует 15 минут, допускает до пяти неверных попыток, повтор доступен через 60 секунд. Общие лимиты по адресу, IP и сутки берутся из `docs/CONSTANTS.md`.
- Самостоятельно восстановить пароль может `user` с подтверждённой почтой. Для старых записей отделяем подтверждение из действующей сессии от восстановления. Сброс пароля отзывает прежние сессии и возвращает ко входу.
- Отдельный код для каждого назначения, HttpOnly-cookie с непрозрачным ключом, защищённый отпечаток кода на сервере. Почта, код и пароль исключены из URL, браузерных хранилищ и логов. Рабочая отправка проверяется на контролируемых почтовых адресах.
- Действующие тексты политики и согласия остаются прежними. Формы проверяют актуальную версию согласия до отправки и перед завершением. Интерфейс на русском, запросы выполняются через `src/api`, тексты находятся в `src/content`.
- Реализация после утверждения плана и в пределах разрешения на изменения серверной авторизации. Без новых библиотек, изменений развертывания и сторонних браузерных запросов.

## Фокус ревью

- Занятый адрес в другом регистре и повтор через минуту дают одинаковую ошибку регистрации и расходуют квоту. Задача 1.
- Старая запись с адресом и согласием, но без признака подтверждения, может подтвердить только собственный сохранённый адрес после входа. Задача 2.
- Код с ведущими нулями, другой браузер и ошибочное назначение кода проверяются отдельно. Задача 3.
- Смена редакции согласия между запросом и отправкой формы требует нового согласия и кода. Задача 3.
- Сброс одновременно с повторным сбросом и входом со старым паролем оставляет действительным один новый пароль и отзывает старые сеансы. Задача 3.

---

### Задача 1. Отклонить регистрацию занятого адреса

**Файлы:** `docs/API_CONTRACT.md`, `docs/CONSTANTS.md`, `apps/backend/src/features/auth/registration.service.ts`, `registration.controller.ts`, `apps/backend/test/registration.integration.mjs`, `apps/frontend/src/components/auth/registration-form.tsx`, `apps/frontend/src/content/auth.ts`, `apps/frontend/src/mocks/auth.ts`, `apps/frontend/src/mocks/auth.test.ts`, `apps/frontend/e2e/test-flow.spec.ts`.

**Интерфейс:** `POST /api/auth/registration/start` с прежним телом. Для занятого адреса `409 EMAIL_ALREADY_EXISTS`, без `Set-Cookie`. Новый адрес получает прежний `202`. Гонка на финальном шаге не создаёт дубликат и не меняет пароль.

- [ ] Обновить контракт и написать тест для синтетического занятого адреса, в том числе в верхнем регистре. Проверить `409`, отсутствие письма и записи о заявке, неизменность пароля и расход квоты по адресу и IP. На фронте проверить ошибку под формой, сохранённый ввод и отсутствие поля кода.
- [ ] Запустить серверные интеграционные тесты и тест мокового API, увидеть падение на прежнем поведении.
- [ ] В `RegistrationService.start` проверить нормализованный адрес под существующей блокировкой. Вернуть результат из транзакции и преобразовать его в `409` после её фиксации, чтобы списанные попытки сохранились. Занятый адрес не расходует общий бюджет писем. В UI и моках показать «Аккаунт с таким адресом уже существует».
- [ ] Запустить `npm run test:integration` в бэкенде, `npm test` и `npm run test:e2e -- --grep "занятый адрес"` во фронтенде. Сохранить коммит `fix(auth): отклонять регистрацию занятой почты`.

### Задача 2. Сохранять подтверждение адреса

**Файлы:** `docs/product.md`, `docs/API_CONTRACT.md`, `docs/CONSTANTS.md`, `docs/privacy.md`, `apps/backend/migrations/20261210000000_email_confirmation.ts`, `apps/backend/src/infrastructure/prisma/schema.prisma`, `apps/backend/src/features/auth/auth.service.ts`, `auth.module.ts`, `email-confirmation.controller.ts`, `email-confirmation.service.ts`, `email-requests-quota.ts`, `registration.service.ts`, `registration-mailer.ts`, `apps/backend/test/email-confirmation.integration.mjs`.

**Интерфейс:** `Account.emailVerifiedAt: Date | null`. Новые аккаунты получают значение вместе с записью о регистрации. Старые получают `null`. Для роли `user` с сессией: `GET /api/auth/email-confirmation → { verified, pending, retryAfterSeconds }`, `POST /api/auth/email-confirmation/start` с `{ consent: true, consentVersion }` → `202`, `POST /api/auth/email-confirmation/complete` с `{ code }` → `204`. Повторная отправка использует `start` и те же лимиты.

- [ ] Записать контракт и тесты на миграцию существующей записи, регистрацию нового пользователя, защиту маршрутов и подтверждение записи без выдачи адреса в ответе. Попытка указать произвольный email в теле отклоняется. Для `admin` публичное восстановление не включается.
- [ ] Запустить интеграционную проверку, увидеть отсутствие признака и эндпоинтов.
- [ ] Добавить поле и временную таблицу заявок подтверждения и восстановления с разными назначениями. Сохранять признак для новых регистраций атомарно. Для старой учётки брать адрес только из сессии, при завершении проверять принадлежность заявки, актуальную редакцию согласия и неизменность адреса. Повторно использовать функции квот и отправки без объединения кодов разных назначений.
- [ ] Накатить миграцию в изолированной базе с существующими аккаунтами. Запустить `npm run prisma:generate`, `npm run typecheck`, `npm run test:integration`. Сохранить коммит `feat(auth): сохранять подтверждение почты аккаунта`.

### Задача 3. Реализовать серверное восстановление

**Файлы:** `docs/API_CONTRACT.md`, `docs/CONSTANTS.md`, `apps/backend/src/features/auth/password-recovery.controller.ts`, `password-recovery.service.ts`, `password-recovery-input.ts`, `registration-mailer.ts`, `registration-code.ts`, `auth.module.ts`, `auth.service.ts`, `apps/backend/test/password-recovery.integration.mjs`.

**Интерфейсы:** `POST /api/auth/password-recovery/start` принимает `{ email, consent: true, consentVersion }`; `GET /api/auth/password-recovery` возвращает `{ pending, retryAfterSeconds }`; `POST /api/auth/password-recovery/resend` возвращает тот же `202 { accepted: true }`, что и `start`; `DELETE /api/auth/password-recovery` отменяет заявку с `204`; `POST /api/auth/password-recovery/complete` принимает `{ code, password }` и при успехе возвращает `204`. Временная cookie `webtest_password_recovery` не является сессией.

- [ ] Описать статусы и написать интеграционные проверки. Первый запрос для подтверждённого, неизвестного и недоступного адреса одинаков по форме и cookie. Только подтверждённый участник получает письмо. Проверить отдельность кода и cookie, 15 минут, пять неверных попыток, 60 секунд, смену согласия, отзыв заявки, одно успешное завершение из двух параллельных и отказ старого входа после сброса.
- [ ] Запустить тесты до реализации и проверить падение по отсутствующим маршрутам.
- [ ] Добавить операции CQRS и отдельный срок жизни заявки. Запросить письмо вне транзакции после её фиксации. Связать код, ключ, назначение и целевой аккаунт. В транзакции повторно проверить право на восстановление и актуальность согласия, погасить код, записать новый хеш и завершить сессии. Синхронизировать выдачу сессии при входе с изменением пароля, повторно сверив хеш под блокировкой записи. Отмена заявки сохраняет ограничения повторной отправки.
- [ ] Выполнить серверные `lint`, `typecheck`, `test`, `build`, затем `test:integration` на PostgreSQL с режимом доставки `fixture`. Сохранить коммит `feat(auth): восстановить пароль по одноразовому коду`.

### Задача 4. Подключить экран восстановления и подтверждение в кабинете

**Файлы:** `apps/frontend/src/app/recover-password/page.tsx`, `apps/frontend/src/components/auth/password-recovery-form.tsx`, `email-confirmation-form.tsx`, `auth-form.tsx`, `account-dashboard.tsx`, `route-access.ts`, `route-access.test.ts`, `apps/frontend/src/config/auth.ts`, `apps/frontend/src/config/legal-navigation.ts`, `apps/frontend/src/content/auth.ts`, `apps/frontend/src/api/auth.ts`, `auth.test.ts`, `apps/frontend/src/schemas/auth.ts`, `auth.test.ts`, `apps/frontend/src/types/auth.ts`, `apps/frontend/src/mocks/auth.ts`, `auth.test.ts`, `apps/frontend/e2e/password-recovery.spec.ts`, `apps/frontend/e2e/integration/password-recovery.spec.ts`.

**Интерфейсы:** `AuthApi.startPasswordRecovery(input)`, `getPasswordRecovery()`, `resendPasswordRecovery()`, `cancelPasswordRecovery()`, `completePasswordRecovery({ code, password })`, `getEmailConfirmation()`, `startEmailConfirmation(input)`, `completeEmailConfirmation({ code })`. Типы запросов и ответов выводятся из схем. В ссылке на вход после восстановления остаётся только проверенный путь теста.

- [ ] Написать тесты схем, маршрута возврата и Playwright. Покрыть подтверждение почты из старой сессии, переход «Забыли пароль?», согласие, ведущий ноль, несовпадение паролей, обновление страницы с заявкой, повторную отправку, смену адреса и возврат по QR после обычного входа. Проверить 360 px в обеих темах и отсутствие личных данных в URL, localStorage и sessionStorage.
- [ ] Запустить проверки до реализации и увидеть падение на отсутствующих методах и экранах.
- [ ] Подключить API и моки с одинаковым поведением. Добавить «Забыли пароль?» на входе и подтверждение сохранённого адреса в кабинете участника. Использовать текущие компоненты, токены и ссылки на юридические страницы. После `204` очистить состояние сессии в React Query, показать «Пароль изменён» и дать перейти ко входу с исходным безопасным маршрутом.
- [ ] Выполнить фронтендовые `lint`, `typecheck`, `test`, `build`, `test:e2e` и `test:integration` на тестовой паре фронтенда и API. Зафиксировать результаты, затем пройти ревью. Сохранить коммит `feat(auth): добавить восстановление пароля и подтверждение адреса`.
