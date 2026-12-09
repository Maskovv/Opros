# Подтверждение электронной почты Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Участник создаёт аккаунт по шестизначному коду из почты и возвращается к тесту, с которого начал регистрацию.

**Architecture:** NestJS хранит короткоживущие заявки и квоты в PostgreSQL, доставляет код через отдельный SMTP-адаптер и создаёт аккаунт только при подтверждении. Next.js показывает оба шага на `/register`. Случайный ключ заявки передаётся в HttpOnly-cookie.

**Tech Stack:** Next.js, NestJS CQRS, TypeScript, Zod, PostgreSQL, Prisma, node-pg-migrate, Nodemailer, Vitest, Node Test Runner, Playwright.

**Spec:** [Подтверждение электронной почты при регистрации](../specs/2026-12-09-email-verification-design.md).

## Global Constraints

- Код состоит из шести цифр, включая ведущие нули. Он действует 15 минут и допускает пять неверных попыток. Повторная отправка возможна через 60 секунд по адресу.
- Действующие учётные записи продолжают работать через обычный вход. Роль публично создаваемого аккаунта — `user`.
- Email, пароль и код исключены из URL, логов и хранилищ браузера. Все тексты интерфейса на русском, запросы браузера идут через `src/api` на Opros.
- Браузер остаётся на домене Opros. Рабочий SMTP — `mail.hosting.reg.ru:465` с TLS, отправитель — `no-reply@oprosnik.tech`. Учётные данные SMTP находятся в серверном окружении. [Настройки Рег.ру](https://help.reg.ru/support/hosting/nastroyka-pochty-regru/nastroyka-pochty-i-pochtovykh-kliyentovv/nastroyka-pochtovykh-kliyentovv) · [SMTP-транспорт Nodemailer](https://nodemailer.com/smtp)
- Настоящая доставка включается после актуализации правил обработки данных и согласования финальных текстов. Проверки разработки используют вымышленные адреса и имитацию доставки.
- Текущие правки тестов и диаграмм в рабочем дереве сохранить. Для реализации использовать изолированное рабочее дерево от коммита с планом. Каждый коммит включает только файлы своей задачи.

## Review Focus

1. Два параллельных запроса с одним правильным кодом создают один аккаунт и одну сессию. Задача 1.
2. Пять параллельных неверных вводов учитываются даже при отклонении формы. Повторная отправка подчиняется общей квоте по адресу. Задачи 1–2.
3. Подмена клиентского IP в присланном заголовке не позволяет обойти лимит. Общий IP площадки допускает согласованный размер группы. Задачи 2 и 4.
4. Сбой SMTP не создаёт аккаунт. Повторный запрос после задержки создаёт новый действующий код. Задачи 2 и 4.
5. Перезагрузка страницы, изменившаяся редакция согласия и открытая сессия администратора обрабатываются без потери исходной ссылки на тест и без подмены сессии. Задачи 1–3.

---

### Задача 1. Заявка, лимит попыток и создание аккаунта

**Файлы:** создать `apps/backend/migrations/20261209000000_registration_verification.ts`, `apps/backend/src/features/auth/registration-code.ts`, `apps/backend/src/features/auth/registration-code.spec.ts`, `apps/backend/test/registration.integration.mjs`. Обновить `apps/backend/src/infrastructure/prisma/schema.prisma` и `apps/backend/src/features/auth/auth.service.ts`.

**Интерфейсы:** `createRegistrationCode(): string`, `digestRegistrationCode(secret: string, requestId: string, code: string): string`; сервис `completeRegistration(requestId: string, code: string, password: string): Promise<{ user: SessionUser; token: string; next: string | null }>`. Текущие `LoginHandler` и `LogoutHandler` сохраняют интерфейсы.

- [ ] Написать проверки примера `"004219"`, срока `15 * 60_000` мс, пяти неверных вводов, замены кода, параллельного успешного подтверждения, действующей сессии и смены редакции согласия. Запустить `npm run test` и убедиться, что новые проверки выявляют отсутствие нового поведения.
- [ ] Добавить таблицу заявок с уникальным нормализованным email, непрозрачным идентификатором, HMAC кода, временем окончания, счётчиком попыток, датой и версией согласия, допустимым путём возврата. Добавить индекс срока для очистки. Удалять просроченные заявки периодически. Миграция добавляет новые структуры в существующую базу.
- [ ] Реализовать подтверждение с блокировкой строки заявки. Вернуть внутренний результат ошибки из транзакции после сохранения счётчика, затем преобразовать его в ошибку API. В успешной транзакции создать пользователя, записать исходное согласие, создать сессию и удалить заявку. После ошибки, связанной со сменой редакции согласия, первый шаг запрашивает актуальную редакцию.
- [ ] Проверить `npm run prisma:generate`, `npm run migrate:up`, `npm run lint`, `npm run typecheck`, `npm run test` на отдельной базе. Проверку параллельного HTTP-подтверждения выполнить после подключения маршрутов в задаче 2. Сохранить коммит `feat(auth): сохранять заявки на подтверждение почты`.

### Задача 2. Контракт регистрации, квоты и доставка

**Файлы:** обновить `docs/API_CONTRACT.md`, `docs/CONSTANTS.md`, `apps/backend/src/features/auth/auth-input.ts`, `auth-input.spec.ts`, `auth.controller.ts`, `auth.module.ts`, `auth.dto.ts`, `auth.service.ts` в той же папке, `apps/backend/src/config/app.config.ts`, `apps/backend/.env.example`, `apps/backend/package.json` и lockfile. Создать `apps/backend/migrations/20261209000100_registration_quota.ts`, `apps/backend/src/features/auth/registration-mailer.ts`, `registration-mailer.spec.ts`. Обновить `apps/backend/test/auth.integration.mjs`, `testing.integration.mjs` и `registration.integration.mjs` с общим помощником регистрации для интеграционных тестов.

**Интерфейсы:**

| Метод | Запрос | Успех |
|---|---|---|
| `POST /api/auth/registration/start` | `{ email, consent: true, consentVersion, next? }` | `202 { accepted: true }`, HttpOnly-cookie заявки |
| `GET /api/auth/registration` | Cookie заявки | `200 { pending: boolean, retryAfterSeconds: number }` |
| `POST /api/auth/registration/resend` | Cookie заявки | `202 { accepted: true }` |
| `POST /api/auth/register` | Cookie заявки и `{ code, password }` | `201 { user: { id, role }, next: string \| null }`, cookie сессии и очистка cookie заявки |

Ошибки: `VALIDATION_ERROR`, `CONSENT_VERSION_INVALID`, `REGISTRATION_CODE_INVALID` для неверного, истёкшего или использованного кода, `REGISTRATION_RATE_LIMITED` со стандартным `Retry-After` и `REGISTRATION_UNAVAILABLE` при выключенном режиме. Завершение с действующей сессией возвращает `409 REGISTRATION_SESSION_ACTIVE`. Имя cookie заявки — `webtest_registration`, с `Path=/api/auth`, `SameSite=Lax`, `HttpOnly` и `Secure` на HTTPS.

- [ ] До реализации обновить контракт, DTO и тесты. Проверить `202` без сессии для нового и занятого адреса, отсутствие обхода через старое тело запроса, возврат к `/t/<slug>?after=<runId>`, отказ для внешнего `next`, сбой SMTP и общий лимит по адресу между запросами. Запустить `npm run test:integration` с `WEBTEST_TEST_DATABASE_URL` и увидеть ожидаемые отказы на старом контракте.
- [ ] Подключить маршруты к CQRS. Повторно проверять `next` на сервере и брать его из заявки после подтверждения. Для занятого адреса выдавать тот же внешний ответ и форму, без отправки кода. Добавить таблицу краткосрочных квот с HMAC-ключами email и IP и индексом срока для периодической очистки. Операции заявки и квот выполнять транзакционно. Применить по адресу не менее 60 секунд между выдачами, квоту до пяти выдач в час и настраиваемую квоту по IP. Проверять, что в локальном режиме используется адрес сокета, а в рабочем режиме — только значение из доверенного входного прокси.
- [ ] Реализовать `RegistrationMailer.sendCode(email: string, code: string): Promise<void>` через Nodemailer с TLS на порту 465 и коротким тайм-аутом. Почтовый адаптер получает письмо после фиксации заявки. Веб-ответ не ждёт SMTP и сохраняет одинаковую форму для занятого адреса и сбоя доставки. При сбое недействительным становится только код той отправки, которая упала. В логах допускаются тип сбоя и счётчик, без содержимого письма и адреса. Режимы `disabled`, `smtp` и `fixture`. `fixture` разрешён только при `NODE_ENV=test`, использует адреса `@webtest.example` и тестовый код `004219`. При `disabled` регистрация возвращает `503`, действующий вход работает.
- [ ] На изолированной PostgreSQL выполнить `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build` и `npm run test:integration`. Новый интеграционный тест проверяет, что после пяти ошибок шестая попытка с правильным кодом отклоняется. Сохранить коммит `feat(auth): подтверждать регистрацию кодом из SMTP`.

### Задача 3. Два шага регистрации и возврат по QR

**Файлы:** обновить `apps/frontend/src/app/register/page.tsx`, `apps/frontend/src/components/auth/auth-form.tsx`, `register-submission.ts` и его тест, `apps/frontend/src/api/auth.ts` и его тест, `apps/frontend/src/config/auth.ts`, `apps/frontend/src/schemas/auth.ts` и его тест, `apps/frontend/src/types/auth.ts`, `apps/frontend/src/content/auth.ts`, `apps/frontend/src/mocks/auth.ts` и его тест. Создать `apps/frontend/src/components/auth/registration-form.tsx`. Обновить `apps/frontend/e2e/test-flow.spec.ts` и `apps/frontend/e2e/integration/test-run.spec.ts`.

**Интерфейсы:** `authApi.startRegistration(input: RegistrationStart): Promise<void>`, `authApi.getRegistration(): Promise<{ pending: boolean; retryAfterSeconds: number }>`, `authApi.resendRegistration(): Promise<void>`, `authApi.register(input: { code: string; password: string }): Promise<SessionResponse & { next: string | null }>`. Операции входа, выхода и просмотра сессии сохраняют сигнатуры.

- [ ] Написать проверки двух шагов в Vitest и Playwright. После первого запроса с согласием пользователь видит поле кода, а `/me` ещё требует входа. Принять `004219` после перезагрузки в том же браузере, отклонить неверный код, после успеха вернуться по QR в тот же тест. Обычная регистрация возвращает в `/me`. Запустить `npm run test` и `npm run test:e2e`, увидеть ожидаемые отказы на прежнем интерфейсе.
- [ ] Оставить вход в существующем компоненте, подключить `RegistrationForm` на `/register`. В первом шаге показывать email и согласие. Во втором — одно текстовое поле с `inputMode="numeric"`, `autoComplete="one-time-code"`, вставкой кода и полем пароля. Использовать нейтральное сообщение о письме, таймер повторной отправки и доступные сообщения об ошибке. Проверять маршрут ответа через `testReturnPath` перед переходом. В моках выдавать только синтетический код и придерживаться того же контракта.
- [ ] Проверить `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e` и пройти новый путь в браузере на ширине 360 px. Сохранить коммит `feat(auth): оформить регистрацию по коду`.

### Задача 4. Сквозная проверка и включение

**Файлы:** обновить `deploy/etalon/.env.example`, `deploy/etalon/compose.yml`, `docs/privacy.md`, `docs/etalon-migration.md` и `.github/workflows/etalon-migration.yml`. Документы `/privacy` и `/consent` обновить согласованными формулировками оператора через `apps/frontend/src/content/legal.ts`.

**Интерфейсы:** `REGISTRATION_MAIL_MODE`, `REGISTRATION_CODE_SECRET`, `REGISTRATION_IP_PER_MINUTE`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`. CI использует режим `fixture`. Caddy перезаписывает `X-Opros-Client-IP` значением своего соединения. Next.js передаёт этот заголовок во внутренний API. API доступен через приватную сеть Compose.

- [ ] Обновить CI и проверить миграцию в изолированной базе с существующим администратором и отправленными ответами. Выполнить оба набора `npm run test:integration`, затем проверку браузера с подставленным `X-Opros-Client-IP` через входной прокси. Убедиться, что лимит не меняется при подмене заголовка.
- [ ] Обновить правила обработки для доставки через Рег.ру и согласовать финальные формулировки с оператором. Включать `smtp` только после этого шага и размещения секретов на сервере. Проверить доставку в контрольные ящики, SPF, DKIM и несколько регистраций через один внешний IP. Согласовать размер группы для нагрузочного прогона и выбрать значение `REGISTRATION_IP_PER_MINUTE` по его результату.
- [ ] Проверить обратимое выключение регистрации через `REGISTRATION_MAIL_MODE=disabled` без отката данных. Повторить вход администратора, QR, получение кода, создание аккаунта, отправку ответов и выход. Сохранить коммит `chore(deploy): подготовить подтверждение почты`.
