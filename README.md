# Видеочат-комната (Video Chat Room)

Веб-приложение для группового видеозвонка **до 4 участников** в одной комнате со встроенным текстовым чатом. Вход по ссылке-приглашению, без регистрации и без серверного хранения истории. Медиа — чистый **WebRTC в топологии mesh**, сигналинг и чат — **Socket.io**.

> Документация проекта: [PRD](.claude/docs/prd-video-chat-room.md) · [TDD / Design](.claude/docs/design-video-chat-room.md) · [Implementation Plan](.claude/docs/impl-video-chat-room.md). Гид для агентов — [CLAUDE.md](CLAUDE.md).

## Стек

React + Vite • Node.js + Express (монолит) • Socket.io • WebRTC mesh • публичный Google STUN • состояние в памяти (без БД) • npm workspaces (монорепа) • Docker.

## Требования

- **Node.js ≥ 20** (см. `.nvmrc`)
- npm ≥ 10 (workspaces)

## Структура монорепы

```
video-chat-room/
├── apps/
│   ├── web/          # React + Vite (клиент)      — @video-chat-room/web
│   └── server/       # Node.js + Express + Socket.io — @video-chat-room/server
├── packages/
│   └── shared/       # общие типы, события, константы — @video-chat-room/shared
├── docker/           # Dockerfile(ы), compose (задача 22)
└── .claude/docs/     # PRD, TDD, Implementation Plan
```

## Установка

```bash
npm install
```

## Команды (из корня репозитория)

| Команда | Описание |
|---|---|
| `npm run dev` | Параллельный запуск сервера и клиента в dev-режиме |
| `npm run build` | Сборка всех пакетов (tsc project references + сборка приложений) |
| `npm run typecheck` | Проверка типов по всей репе (`tsc --build`) |
| `npm run lint` | ESLint по всей репе |
| `npm run format` | Форматирование Prettier (`format:check` — только проверка) |
| `npm test` | Тесты по всем воркспейсам |

Скрипт можно запускать в конкретном воркспейсе:

```bash
npm run dev --workspace @video-chat-room/server
```

## Тесты

```bash
npm test                                  # unit (сервер + клиент)
npm run test:coverage -w @video-chat-room/server   # покрытие домена
# E2E (нужны браузеры Playwright и собранный проект):
npm run build && npx playwright install chromium
npm run e2e --workspace @video-chat-room/web
```

## Деплой (Docker)

Один контейнер: Node раздаёт собранный клиент и поднимает Socket.io ([Dockerfile](Dockerfile), multi-stage).

```bash
docker build -t video-chat-room .
docker run -p 3000:3000 -e NODE_ENV=production video-chat-room
# или через compose:
docker compose up -d --build
```

**Переменные окружения** (см. [.env.example](.env.example)): `PORT`, `NODE_ENV`, `CLIENT_ORIGIN`. STUN для клиента берётся из `packages/shared` (переопределяется `VITE_STUN_URLS` на этапе сборки).

**HTTPS/WSS обязателен в проде** (`getUserMedia`/WebRTC работают только в защищённом контексте). TLS терминируется на reverse-proxy — в комплекте профиль с авто-сертификатом Caddy:

```bash
# укажите домен в docker/Caddyfile, затем:
docker compose --profile tls up -d --build
```

В dev защищённый контекст обеспечивает `localhost` — отдельный TLS не нужен.

## Статус

Реализация завершена по [Implementation Plan](.claude/docs/impl-video-chat-room.md) (задачи 1–22): монорепа → сервер (комнаты, сигналинг, чат) → клиент (React/Vite) → WebRTC mesh → UI → тесты (unit + integration + E2E) → Docker.
