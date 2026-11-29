# Константы проекта

## Роли и маршруты

Роли сессии: `admin` и `user`. Респондент может пользоваться публичными маршрутами.

| Зона | Маршруты |
|---|---|
| Респондент | `/e/[slug]`, `/t/[slug]`, `/thanks` |
| Вход, регистрация и документы | `/login`, `/register`, `/privacy`, `/consent` |
| Кабинет | `/me` |
| Админка | `/admin/events`, `/admin/events/[id]/form`, `/admin/questions`, `/admin/questions/import`, `/admin/tests`, `/admin/tests/[id]`, `/admin/tests/[id]/results`, `/admin/respondents` |

## Эндпоинты авторизации

- `POST /api/auth/login`
- `POST /api/auth/register`
- `GET /api/auth/me`
- `POST /api/auth/logout`

## Лимиты

| Правило | Значение |
|---|---|
| Блоков в тесте | Максимум 10 |
| Вопросов в блоке | Максимум 5 |
| Длительность теста | От 5 до 10 минут |
| Шкалы оценки | 5 и 10 баллов |
| Длина пароля при регистрации | От 12 до 128 символов включительно |
| Номер первой страницы списка | 1 |

## Публичная регистрация на мероприятие

- `GET /api/events/{slug}/registration-form`
- `POST /api/events/{slug}/registrations`
- Типы полей: `text`, `email`, `tel`.
- Ключ поля начинается с латинской буквы. После неё допустимы латинские буквы, цифры, дефис и подчёркивание.
