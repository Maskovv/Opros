# Запуск платформы из двух приложений

`apps/frontend` — Next.js с рабочими экранами и общими компонентами в оформлении эталона. `apps/backend` — NestJS с CQRS, Prisma и отдельными SQL-миграциями PostgreSQL. Источники требований — [ТЗ](product.md), [обработка данных](privacy.md) и [контракт API](API_CONTRACT.md).

## Локальный запуск

Нужны Node.js 24 и PostgreSQL 16 с ICU для поиска независимо от регистра, в том числе по кириллице. Для проверки создайте отдельную базу и используйте только вымышленные данные. Заполните `apps/backend/.env` по примеру `apps/backend/.env.example`. `DATABASE_URL` указывает на новую базу, `CONSENT_VERSION` задаёт версию согласия для этого запуска.

В первом терминале из корня репозитория выполните:

```powershell
Set-Location apps/backend
npm ci
npm run prisma:generate
npm run migrate:up
$env:WEBTEST_ADMIN_EMAIL = Read-Host 'Почта локального администратора'
$env:WEBTEST_ADMIN_PASSWORD = Read-Host 'Пароль локального администратора' -MaskInput
npm run auth:create-admin
Remove-Item Env:WEBTEST_ADMIN_PASSWORD, Env:WEBTEST_ADMIN_EMAIL
npm run start:dev
```

Для фронтенда скопируйте `apps/frontend/.env.example` в `apps/frontend/.env.local`. Задайте `NEXT_PUBLIC_CONSENT_VERSION` равным `CONSENT_VERSION` бэкенда и оставьте `NEXT_PUBLIC_USE_MOCKS=false`. Во втором терминале из корня репозитория выполните:

```powershell
Set-Location apps/frontend
npm ci
npm run dev
```

Сайт открывается на `http://localhost:3001`. PostgreSQL принимает подключения от API, а браузер отправляет запросы через Next.js на том же origin.

Для проверки с телефона подключите оба устройства к одной сети. В PowerShell выполните `ipconfig`, затем запустите фронтенд командой `npm.cmd run dev -- --hostname 192.168.1.7`, подставив IPv4 своего компьютера. Откройте админку по этому же IPv4 на порту 3001. «Начать тест» открывает QR в отдельной вкладке ведущего. Отсканируйте его с телефона, войдите под тестовым участником и подтвердите согласие. После нажатия «Старт» вопросы появятся у участников. «Завершить тест» после подтверждения закрывает вход и оставляет до 10 секунд для автоматической отправки заполненного. PostgreSQL и NestJS остаются доступны только самому компьютеру.

## Сервер

Перед публикацией получите у заказчицы или юриста согласованные тексты для `/privacy` и `/consent`, замените заглушки, используя `apps/frontend/src/content/legal.ts`, и задайте версию опубликованного согласия. Смена версии требует новой сборки фронтенда и одновременного обновления бэкенда.

В `deploy/etalon/.env` задайте параметры по примеру `.env.example`. В `DATABASE_URL` используйте хост `postgres`, а специальные символы учётных данных закодируйте для URL. Для первого развёртывания из корня репозитория:

```bash
docker compose --env-file deploy/etalon/.env -f deploy/etalon/compose.yml up -d --build
docker compose --env-file deploy/etalon/.env -f deploy/etalon/compose.yml run --rm -e WEBTEST_ADMIN_EMAIL -e WEBTEST_ADMIN_PASSWORD backend npm run auth:create-admin
```

Вторая команда использует переменные администратора из окружения терминала. Вход в рабочем окружении использует cookies с атрибутом `Secure`. Направьте домен на HTTPS reverse proxy, который проксирует запросы к `127.0.0.1:3001`. В Compose PostgreSQL и NestJS слушают внутри сети контейнеров, а миграции выполняются перед запуском NestJS. Перед обновлением сохраните резервную копию PostgreSQL. История локальных моков и данные прежней Prisma-схемы не импортируются автоматически.

После публикации согласованных документов для регистрации установите в серверном `.env` `REGISTRATION_MAIL_MODE=smtp`. Создайте `REGISTRATION_CODE_SECRET` командой `openssl rand -hex 32`. Укажите `SMTP_HOST=mail.hosting.reg.ru`, `SMTP_PORT=465`, `SMTP_USER` и `SMTP_FROM` с адресом ящика отправителя, а также `SMTP_PASSWORD`. Храните файл окружения на сервере. Режим по умолчанию `disabled`. Для автоматических проверок используется `NODE_ENV=test` с `REGISTRATION_MAIL_MODE=fixture`.

Для ограничения отправки по IP внешний Caddy должен перезаписать заголовок, передаваемый в Next.js. При прямом подключении клиентов к Caddy добавьте:

```caddyfile
reverse_proxy 127.0.0.1:3001 {
    header_up X-Opros-Client-IP {remote_host}
}
```

Оставьте порт Next.js доступным только на loopback, а порт NestJS — внутри сети Compose. По умолчанию `REGISTRATION_DAILY_LIMIT` допускает 1400 запросов кода за сутки UTC и до 2800 на стыке двух дней. Сверьте это с лимитом тарифа и другими письмами ящика. После запуска проверьте доставку на контролируемый ящик и вход по подтверждённой учётной записи.
