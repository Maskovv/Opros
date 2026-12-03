# Архитектура платформы

## Приложения

- `apps/frontend` использует Next.js, TypeScript, Tailwind и TanStack Query. Пути `/src` ниже указаны относительно этого приложения.
- `apps/backend` использует NestJS, CQRS и PostgreSQL. Контроллеры вызывают команды и запросы из `src/features`, авторизация использует серверные сессии, а SQL-миграции запускаются через `node-pg-migrate`. Соединение с PostgreSQL управляется Prisma.
- В браузере сохраняется префикс `/api` того же origin. Next.js проксирует запросы к `BACKEND_ORIGIN`, где NestJS принимает маршруты с префиксом `/api/v1`. Каждый пакет собирается отдельно. Команды приведены в [руководстве по запуску](etalon-migration.md).
- Корневой Next.js сохранён как прежняя версия для сравнения.

## Структура
/src/app — маршруты
/src/api — весь доступ к данным (client.ts и модули auth, events, registrations, questions, tests, submissions, respondents)
/src/components — компоненты (в /charts диаграммы)
/src/content — тексты интерфейса и юридические тексты
/src/config — limits.ts и прочие константы
/src/lib — emoji.ts, chartPalette.ts, утилиты
/src/mocks — моковые данные
/src/schemas — zod-схемы
/src/types — типы
/src/styles — tokens.css
/docs — документация

## Слой API и моки
- Компоненты не вызывают fetch напрямую. Только функции из /src/api.
- NEXT_PUBLIC_USE_MOCKS=true|false. При true слой использует /src/mocks с небольшой задержкой, при false делает запросы на /api/*.
- Типы в /src/types, схемы zod в /src/schemas. Ответы API проверяются схемами, чтобы расхождение с бэком падало сразу и понятно.
- Для реального режима задаются `NEXT_PUBLIC_USE_MOCKS=false`, `BACKEND_ORIGIN` и действующая версия согласия. Компоненты используют одинаковые методы в обоих режимах.

## Форматы
- Ошибка: { error: { code: string, message: string, fields?: Record<string,string> } }
- Список: запрос ?page=&pageSize=, ответ { items, total, page, pageSize }
- Авторизация: сессия в httpOnly-cookie, запросы с credentials: 'include'. Роли admin и user. Защита /admin/* через middleware и проверку роли по GET /api/auth/me.

## Контракт с бэкендом
- Файл /docs/API_CONTRACT.md. Для каждого эндпоинта: метод, путь, доступ, тело запроса, ответ, коды ошибок.
- Новый эндпоинт сначала пишется в контракт, потом используется.
- Эндпоинты и их пути зафиксированы в docs/CONSTANTS.md.

## Моки
Моки условные, правдоподобные: русские имена, настоящие формулировки вопросов, неровные распределения оценок. Числа берутся только из docs/CONSTANTS.md. Это один раз объявляется в README, в разделе «Источники данных».
