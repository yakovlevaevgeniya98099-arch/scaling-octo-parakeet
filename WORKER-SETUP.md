# Worker: доступ по Telegram ID, захват страниц, сигналы

Серверная часть ToolLens 3.1 на Cloudflare Workers. Проверяет подпись Telegram, ведёт список разрешённых ID, скачивает страницы для Evidence Vault и считает сигналы сообщества.

## 1. Подготовка

```bash
npm i -g wrangler
wrangler login
cd worker
wrangler kv namespace create KEYS
```

Скопируйте `id` из вывода в `worker/wrangler.toml`.

Секреты:

```bash
wrangler secret put TOKEN_SECRET        # случайная строка ≥ 32 символов
wrangler secret put TELEGRAM_BOT_TOKEN  # токен бота из BotFather
```

Переменные в `wrangler.toml`:

```toml
[vars]
ADMIN_TELEGRAM_IDS = "1633027198"
SESSION_TTL_HOURS = "24"
```

Администраторов можно несколько — через запятую. Админ всегда имеет доступ и не хранится в KV.

## 2. Деплой

```bash
wrangler deploy
```

Получите `https://toollens.<account>.workers.dev`.

## 3. Сборка приложения

```bash
cd ..
node build/assemble.mjs \
  --api=https://toollens.<account>.workers.dev \
  --bot=toolLens_bot \
  --admins=1633027198
```

`--api` подставляет адрес для `/api/auth/telegram`, `/api/capture` и `/api/signals`.

## Эндпоинты

| Метод | Путь | Доступ | Назначение |
|---|---|---|---|
| POST | `/api/auth/telegram` | все | `{initData}` → `{token, exp, user}`, 403 если ID не разрешён |
| GET | `/api/auth/verify` | Bearer | `{ok, exp, sub, admin}` |
| GET | `/api/admin/users` | админ | список разрешённых |
| POST | `/api/admin/users` | админ | `{id, label, role}` — добавить; `role: "work"` включает раздел WORK |
| DELETE | `/api/admin/users` | админ | `{id}` — убрать |
| POST | `/api/capture` | все | `{url}` → `{status, html, sha256}` |
| POST | `/api/work/audit` | все авторизованные | событие журнала WORK `{action, playbook}` |
| GET | `/api/work/audit` | админ | последние 100 событий |
| GET | `/api/my/tools` | пользователь | личные закладки и записи |
| POST | `/api/my/tools` | пользователь | `{toolId}` или `{custom:{name,url,note}}` |
| DELETE | `/api/my/tools` | пользователь | `{toolId}` или `{customId}` |
| GET | `/api/work/custom` | WORK, админ | записи WORK от администратора |
| POST | `/api/work/custom` | админ | `{kind,title,url,description,steps}` |
| DELETE | `/api/work/custom` | админ | `{id}` |
| POST | `/api/signals` | все | `{toolId, vote}` |
| GET | `/api/signals?ids=a,b` | все | агрегированные голоса |
| GET | `/api/health` | все | живость |

## Как устроена проверка

1. Клиент присылает `initData` из Telegram WebApp.
2. Worker считает `HMAC-SHA256(WebAppData, bot_token)` и сверяет `hash`; `auth_date` старше 24 часов отклоняется.
3. Достаёт `user.id`, сравнивает с `ADMIN_TELEGRAM_IDS` и записями `user:<id>` в KV; роль берётся из записи (`work` или `user`).
4. Выдаёт токен `{sub, exp, adm}` на 24 часа, подписанный `TOKEN_SECRET`.
5. Каждый `/api/auth/verify` заново проверяет, что доступ не отозван.

Подделать `initData` без токена бота нельзя: подпись считается секретом, которого нет в клиенте.

## Безопасность

- `TOKEN_SECRET` и `TELEGRAM_BOT_TOKEN` — только через `wrangler secret`, не в репозитории.
- `/api/capture` блокирует localhost, частные сети и метаданные облака (SSRF), ограничивает ответ 2 МБ и 15 секундами.
- Отзыв доступа действует немедленно: `/api/auth/verify` возвращает 401, клиент показывает экран отказа.
- Ключей доступа в системе нет — только Telegram ID.

## Локальная альтернатива

Тот же обработчик запускается в Node: `server/local.mjs` (статика + API + файловый KV в `.state/`). Удобно для отладки и для временного туннеля.
