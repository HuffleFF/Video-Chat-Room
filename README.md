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

## Статус

Каркас монорепы и тулинг (задача 1 плана). Прикладной код добавляется по [Implementation Plan](.claude/docs/impl-video-chat-room.md): `packages/shared` → сервер → клиент → медиа/WebRTC → UI → тесты → деплой.
