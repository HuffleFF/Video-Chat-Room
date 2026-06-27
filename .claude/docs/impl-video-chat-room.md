# Implementation Plan — Видеочат-комната (Video Chat Room)

| | |
|---|---|
| **Документ** | Implementation Plan (IP) |
| **Версия** | 1.0 |
| **feature-name** | `video-chat-room` |
| **Основан на** | `prd-video-chat-room.md` (PRD v1.0), `design-video-chat-room.md` (TDD v1.0) |
| **Шаблон** | `prd-tasks.mdc` |

> Список атомарных задач (0.25–1 дня каждая), из которых состоит реализация фичи.
> Порядок отражает зависимости: монорепа → shared → сервер → клиент-инфра → медиа/WebRTC → UI → edge-cases → тесты → деплой.
> Ссылки: `_Requirements:_` — ID/пункты из PRD; `Design:` — раздел(ы) TDD.

---

## Легенда зависимостей

- **Блок A. Каркас и общие контракты** (задачи 1–2) — фундамент, делать первым.
- **Блок B. Сервер** (3–6) — зависит от A.
- **Блок C. Клиент: инфраструктура и старт** (7–9) — зависит от A, частично параллельно B.
- **Блок D. Медиа и WebRTC** (10–12) — зависит от B+C.
- **Блок E. UI комнаты** (13–17) — зависит от C+D.
- **Блок F. Edge-cases и устойчивость** (18) — зависит от D+E.
- **Блок G. Тесты** (19–21) — параллельно по мере готовности модулей.
- **Блок H. Деплой** (22) — финальный.

---

# Implementation Plan

## Блок A. Каркас и общие контракты

- [x] 1. Инициализация монорепы и тулинга
  - Поднять npm/pnpm workspaces со структурой `apps/web`, `apps/server`, `packages/shared`, `docker/`.
  - 1.1. Создать корневой `package.json` с workspaces и общими скриптами (`dev`, `build`, `lint`, `test`).
  - 1.2. Настроить TypeScript (базовый `tsconfig` + project references на 3 пакета).
  - 1.3. Настроить ESLint + Prettier единым конфигом на всю репу.
  - 1.4. Завести `.gitignore`, `.editorconfig`, `README` с командами запуска.
  - _Requirements: раздел 7 (стек), Design: §2 (структура монорепы)_

- [x] 2. Пакет `packages/shared` — общие типы, события и константы
  - Единый источник истины для контрактов клиент↔сервер.
  - 2.1. `constants.ts`: `MAX_PARTICIPANTS=4`, `MAX_NAME_LEN=30`, `MAX_MESSAGE_LEN` (≈1000), `STUN_URLS`, throttle-параметры.
  - 2.2. `types.ts`: `Participant`, `ChatMessage`, `Room` (концептуально), payload-типы.
  - 2.3. `events.ts`: имена Socket.io-событий + payload-схемы (C→S и S→C), коды ошибок (`ROOM_FULL`, `INVALID_NAME`).
  - 2.4. Экспорт публичного API пакета (`index.ts`), сборка типов.
  - _Requirements: F-05, F-19/38, F-40, Design: §2, §5, §6_

## Блок B. Сервер (Node.js + Express + Socket.io)

- [x] 3. Bootstrap сервера: Express + HTTP(S) + Socket.io
  - Поднять Express, прицепить Socket.io с CORS-origin, раздача статики клиента + health-эндпоинт.
  - 3.1. `index.ts`: создание Express-приложения, http-сервера, инициализация Socket.io.
  - 3.2. CORS-origin из env (`CLIENT_ORIGIN`); чтение `PORT`, `NODE_ENV`.
  - 3.3. Раздача собранного клиента (`apps/web/dist`) + `/health`.
  - 3.4. Базовый graceful shutdown.
  - _Requirements: F-35, раздел 7 (HTTPS/CORS), Design: §4 (index.ts), §12_

- [x] 4. Доменный слой: `RoomManager`, `Room`, `Participant` (in-memory)
  - In-memory реестр комнат с ленивым созданием и удалением.
  - 4.1. `Participant`: `socketId`, `displayName`, `micEnabled`, `cameraEnabled`, `joinedAt`.
  - 4.2. `Room`: `participants: Map`, `messages: []`, `createdAt`; методы `add/remove/list`, `pushMessage`.
  - 4.3. `RoomManager`: `getRoom`/ленивое `createRoom`, `joinRoom` с **атомарной** проверкой лимита (без `await` в критической секции), `leaveRoom`.
  - 4.4. Удаление комнаты (id + история) при `participants.size === 0`.
  - _Requirements: F-05 (атомарный лимит), US-5, US-10 (жизненный цикл), F-09/F-25, Design: §3 (жизненный цикл), §4, §6 (атомарность)_

- [x] 5. Валидация и санитизация на сервере (`lib/validation`)
  - 5.1. `sanitizeName`: trim, ≤30, whitelist-символы (кир/лат, цифры, пробел, `-._`), отказ при пустом.
  - 5.2. `validateMessage`: непустой после trim, ≤`MAX_MESSAGE_LEN`, sanitize текста.
  - 5.3. Простой throttle/token-bucket на `chat-message` (минимальный интервал между сообщениями).
  - _Requirements: F-19/38, F-39, F-40, п.24, Design: §4 (lib/validation), §10_

- [x] 6. Socket.io-обработчики (`socket/handlers`)
  - Маршрутизация событий → доменные методы; relay сигналинга 1:1; broadcast чата/событий в комнату.
  - 6.1. `join-room`: sanitize имени → лимит → ack `{ selfId, participants[], messages[] }` или `{ ok:false, reason }`; `socket.join`; broadcast `user-joined` + `system-message`.
  - 6.2. Relay сигналинга: `signal-offer` / `signal-answer` / `signal-ice` → адресно `to` с подстановкой `from`.
  - 6.3. `chat-message`: валидация → `pushMessage` → broadcast `chat-message` всем в комнате.
  - 6.4. `media-state`: обновить флаги участника → broadcast `media-state` остальным.
  - 6.5. `disconnect` / `leave-room`: `remove` → broadcast `user-left` + `system-message`; при пустой комнате — удаление.
  - _Requirements: US-4, US-5, US-8, US-9, US-7, US-10, US-11, F-12..F-18, Design: §6 (контракты), §7 (флоу)_

## Блок C. Клиент: инфраструктура и старт

- [x] 7. Каркас клиента (React + Vite)
  - 7.1. Инициализация Vite + React + TS в `apps/web`; роутинг (`/` StartScreen, `/room/:roomId` RoomScreen).
  - 7.2. Подключение `packages/shared`; базовая тема/layout, глобальные стили (десктоп от 1024px).
  - 7.3. Feature-detect WebRTC (`RTCPeerConnection`, `getUserMedia`) на загрузке → экран-заглушка при отсутствии.
  - _Requirements: F-36, раздел 6 (экраны), Design: §4 (клиент), §8_

- [x] 8. `socketClient` — типизированная обёртка над socket.io-client
  - 8.1. Инициализация соединения, типизированные `emit`/`on` по `events.ts`.
  - 8.2. Обработка `connect_error`/`connect_timeout` → состояние «сервер недоступен».
  - 8.3. Промис-обёртка для `join-room` ack.
  - _Requirements: F-35, US-13, Design: §4 (socketClient), §6_

- [x] 9. `StartScreen` + создание/вход в комнату
  - 9.1. Поле имени с клиентской валидацией (≤30, без спецсимволов, не пустое) и подсказками.
  - 9.2. Кнопка «Создать комнату»: генерация `roomId` (`crypto.randomUUID()`/nanoid) → переход на URL.
  - 9.3. Сценарий входа по ссылке: чтение `roomId` из URL → тот же экран ввода имени перед подключением.
  - _Requirements: US-1, US-2, US-4, F-01, F-02, F-04, F-05a, Design: §4, §5 (roomId на клиенте)_

## Блок D. Медиа и WebRTC

- [x] 10. `useLocalMedia` — локальные камера/микрофон
  - 10.1. `getUserMedia({audio,video})`; медиа включены по умолчанию.
  - 10.2. Тумблер микрофона: `audioTrack.enabled = false/true` + emit `media-state`.
  - 10.3. Тумблер камеры: `videoTrack.stop()` + `replaceTrack(null)` (выкл) / новый `getUserMedia` + `replaceTrack` (вкл) — освобождение устройства.
  - 10.4. Обработка отказа в доступе и отсутствия устройств: остаёмся в комнате с выключенными устройствами.
  - 10.5. `track.onended` (потеря устройства) → флаг в `false` + `media-state`.
  - _Requirements: US-6, US-7, US-12, F-06, F-09/F-10, п.13/14/19/20, F-33, Design: §7.3_

- [x] 11. `PeerConnectionManager` — mesh из RTCPeerConnection
  - По одному `RTCPeerConnection` на удалённого пира.
  - 11.1. Конфиг ICE (Google STUN из shared/env); создание/teardown PC по событиям `user-joined`/`user-left`.
  - 11.2. Правило инициатора (защита от glare): «ранний участник создаёт оффер новичку».
  - 11.3. `createOffer`/`createAnswer`, `setLocal/RemoteDescription`, trickle ICE через `socketClient`.
  - 11.4. `ontrack` → проброс удалённых потоков в UI; `replaceTrack` при тумблере камеры.
  - 11.5. STUN недоступен / строгий NAT — не падаем, остальные пары работают.
  - _Requirements: US-6, F-06, F-34, Design: §3 (правило оффера), §6, §7.1, §13_

- [x] 12. `usePeers` — состояние удалённых участников
  - 12.1. Редьюсер участников (имена, медиа-флаги) по событиям `user-joined`/`user-left`/`media-state`.
  - 12.2. Синхронизация списка участников и видеосетки в реальном времени.
  - _Requirements: US-9, F-16, Design: §4 (usePeers)_

## Блок E. UI комнаты

- [x] 13. `RoomScreen` + оркестрация хуков
  - Композиция `VideoGrid` + `ControlBar` + `ChatPanel`/`ParticipantList`; подключение `useRoom`/`useLocalMedia`/`usePeers`/`useChat`.
  - _Requirements: US-6, US-8, US-9, F-07, Design: §4 (RoomScreen)_

- [x] 14. `VideoGrid` + `VideoTile`
  - 14.1. Адаптивная сетка 1–4 плитки (например 2×2), self-view отдельно.
  - 14.2. `VideoTile`: видео или заглушка-силуэт + имя-оверлей + иконка перечёркнутого микрофона.
  - 14.3. Autoplay: воспроизведение удалённого медиа после жеста входа; до жеста — заглушка / «включить звук».
  - _Requirements: US-6, US-7, US-12, US-13, F-07, F-08, п.16/18, F-37, Design: §4, §8 (autoplay)_

- [ ] 15. `ControlBar`
  - Кнопки микрофона, камеры, выхода («Выйти» → `leave-room`); копирование ссылки-приглашения с подтверждением.
  - _Requirements: US-3, US-7, US-10, F-03, F-09/F-10, F-17, Design: §4_

- [ ] 16. `ChatPanel` + `useChat`
  - 16.1. Отправка сообщений (запрет пустых/пробельных), приём через `socketClient`.
  - 16.2. История (включая поздний вход), автоскролл к новому сообщению.
  - 16.3. Рендер времени HH:MM в локали (`lib/time-format`); рендер пользовательских и системных сообщений (только как текст, без `dangerouslySetInnerHTML`).
  - _Requirements: US-8, US-9, F-12, F-13, F-14, F-15, F-39, п.24, Design: §4 (useChat), §6 (пример чата), §10_

- [ ] 17. `ParticipantList`
  - Актуальный список участников в реальном времени; различение одинаковых имён по внутреннему id (id в UI не показывается).
  - _Requirements: US-9, F-16, F-30, Design: §4, §5_

## Блок F. Edge-cases и устойчивость

- [ ] 18. Экраны/баннеры ошибок и крайних случаев
  - 18.1. «Комната заполнена» + кнопка повторить вход (ack `ROOM_FULL`).
  - 18.2. Баннер отказа в доступе к устройствам (остаёмся в комнате).
  - 18.3. Экран «сервер недоступен» (`connect_error`).
  - 18.4. Экран «WebRTC не поддерживается» (feature-detect).
  - 18.5. Жест для autoplay (gate перед воспроизведением удалённого аудио).
  - 18.6. Несколько вкладок / перезагрузка — поведение как новый вход (проверить, спец. кода не требуется).
  - _Requirements: US-5, US-11, US-12, US-13, F-33..F-37, Design: §8 (таблица edge-cases)_

## Блок G. Тестирование

- [ ] 19. Unit-тесты сервера
  - `RoomManager` (лимит 4, гонка за слот, ленивое создание/удаление, история для позднего входа); `sanitizeName`/`validateMessage` (границы: 30 символов, спецсимволы, пустое/пробелы, длинный текст).
  - _Requirements: US-1, US-5, US-8, F-05, F-19/38, F-40, Design: §11 (цель ≥90% домена)_

- [ ] 20. Unit-тесты клиента + Integration Socket.io
  - 20.1. Клиент: `time-format`, валидация имени, редьюсеры пиров/чата.
  - 20.2. Integration-харнесс на `socket.io-client`: join→ack, 5-й→`ROOM_FULL`, гонка двоих за 1 слот, chat broadcast, `media-state`, disconnect→`user-left`+system, удаление комнаты.
  - _Requirements: US-5, US-8, US-9, US-10, Design: §11_

- [ ] 21. E2E-тесты (Playwright, мульти-контекст)
  - Фейковые устройства (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`): сетка 2×2, чат у всех, тумблеры микрофона/камеры меняют индикаторы, «Комната заполнена», выход убирает плитку, поздний вход видит историю.
  - _Requirements: US-5..US-10, Design: §11 (E2E)_

## Блок H. Деплой

- [ ] 22. Docker и конфигурация деплоя
  - 22.1. Multi-stage Dockerfile: `vite build` клиента → `dist`; сборка сервера; финальный образ — Node раздаёт статику + Socket.io.
  - 22.2. Env-конфиг: `PORT`, `CLIENT_ORIGIN`, `STUN_URLS`, `NODE_ENV`.
  - 22.3. HTTPS/WSS: терминация TLS (reverse-proxy Caddy/nginx или на Node); dev на `localhost`.
  - 22.4. (опц.) compose / reverse-proxy конфиг согласно выбранной топологии.
  - _Requirements: раздел 7 (HTTPS), Design: §12_

---

## Открытые вопросы (из TDD §14) — уточнить до/во время реализации

1. Точный whitelist символов имени (задача 5.1) — подтвердить с продуктом.
2. Конкретные значения лимита длины сообщения и throttle (задачи 2.1, 5.3).
3. Топология деплоя и терминация TLS (задача 22).
4. Мягкий потолок размера истории чата в памяти (задачи 4.2, 16.2).
5. Perfect-negotiation vs простое правило инициатора (задача 11.2).
