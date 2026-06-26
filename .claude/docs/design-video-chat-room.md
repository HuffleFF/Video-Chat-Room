# TDD — Видеочат-комната (Video Chat Room)

| | |
|---|---|
| **Документ** | Technical Design Document (TDD) |
| **Версия** | 1.0 |
| **feature-name** | `video-chat-room` |
| **Основан на** | `prd-video-chat-room.md` (PRD v1.0) |
| **Шаблон** | `prd-create-tdd.mdc` |
| **Стек (подтверждён)** | React + Vite • Node.js + Express (монолит) • Socket.io • WebRTC mesh • публичный STUN • состояние в памяти • монорепа • Docker |

> Документ описывает, **как** реализовать фичу из PRD, чтобы разработчик мог сразу приступать. Архитектура медиаслоя — **чистый WebRTC в топологии mesh** + **Socket.io** как сигнальный сервер и транспорт чата; **без LiveKit/SFU и без MongoDB** (явно подтверждено заказчиком, соответствует разделу 7 PRD). База данных и персистентное хранилище не используются.

---

## 1. Overview / Контекст

**Цель.** Веб-приложение для группового видеозвонка до 4 участников в одной комнате со встроенным текстовым чатом. Вход по ссылке, без регистрации, без серверного хранения истории.

**Ссылка на PRD.** `prd-video-chat-room.md` (v1.0). Все функциональные требования (F-01…F-18 и Must/Should-пункты раздела 4) и user stories US-1…US-13 — источник истины; настоящий TDD не меняет их объём.

**Ключевые архитектурные ограничения (из PRD, раздел 7):**

- Топология медиа — **WebRTC mesh (P2P)**. При N участниках — N·(N−1)/2 соединений; для 4 участников — 6 соединений на комнату, по 3 исходящих потока с клиента. Это и есть техническое обоснование лимита в 4 участника.
- **Socket.io** — единственный сигнальный канал: обмен SDP-офферами/ответами и ICE-кандидатами, текстовый чат, системные события, атомарный контроль лимита.
- **ICE/NAT** — только публичные Google STUN (`stun.l.google.com:19302`). TURN не используется; недостижимость отдельной пары при строгом NAT — допустима.
- **Состояние комнат и участников** — только в памяти Node-процесса. Без БД, без персистентности. На клиенте между перезагрузками ничего не сохраняется (без localStorage).
- **HTTPS обязателен** — `getUserMedia`/WebRTC работают только в защищённом контексте (HTTPS или localhost).

**Что вне объёма TDD** (повторяет Non-Goals PRD): auth, persistence, авто-реконнект, TURN, индикатор говорящего, привилегии модератора, мобильная адаптация, демонстрация экрана/запись, i18n.

---

## 2. Current Architecture & Codebase Summary

**Статус: гринфилд.** В репозитории на момент написания присутствует только PRD (`/mnt/project/prd-video-chat-room.md`); прикладного кода (контроллеры, сервисы, схемы) нет, конспектировать нечего. Поэтому ниже зафиксирована **предлагаемая структура монорепы**, от которой стартует разработка.

```
video-chat-room/                 # корень монорепы (npm/pnpm workspaces)
├── apps/
│   ├── web/                     # React + Vite (клиент)
│   │   ├── src/
│   │   │   ├── pages/           # StartScreen, RoomScreen
│   │   │   ├── components/      # VideoGrid, VideoTile, ControlBar, ChatPanel, ParticipantList, Modals
│   │   │   ├── webrtc/          # PeerConnectionManager, mediaDevices, iceConfig
│   │   │   ├── signaling/       # socketClient (обёртка над socket.io-client)
│   │   │   ├── hooks/           # useRoom, useLocalMedia, useChat, usePeers
│   │   │   └── lib/             # sanitize, validation, time-format
│   │   └── vite.config.ts
│   └── server/                  # Node.js + Express + Socket.io
│       ├── src/
│       │   ├── index.ts         # bootstrap: Express + http(s) + Socket.io
│       │   ├── socket/          # io-handlers: join, signaling, chat, disconnect
│       │   ├── domain/          # RoomManager, Room, Participant (in-memory)
│       │   └── lib/             # sanitize, validation, constants
│       └── ...
├── packages/
│   └── shared/                  # общие типы и константы клиент↔сервер
│       └── src/
│           ├── events.ts        # имена и payload-схемы Socket.io событий
│           └── constants.ts     # MAX_PARTICIPANTS=4, MAX_NAME_LEN=30, STUN_URLS, …
├── docker/                      # Dockerfile(ы), compose, reverse-proxy конфиг
└── package.json                 # workspaces
```

**Принцип:** `packages/shared` — единый источник имён событий, payload-типов и числовых лимитов, чтобы клиент и сервер не расходились.

---

## 3. Proposed Architecture / High-Level Design

Сервер выступает **только сигнальным узлом и брокером чата**. Медиа (видео/аудио) идёт напрямую между браузерами по P2P-соединениям; сервер их не видит и не маршрутизирует.

```mermaid
graph TD
  subgraph CA["Браузер — участник A"]
    AUI["React UI (Vite)"]
    ARTC["RTCPeerConnection ×до 3"]
    ASIO["socket.io-client"]
  end
  subgraph CB["Браузер — участник B"]
    BUI["React UI"]
    BRTC["RTCPeerConnection ×до 3"]
    BSIO["socket.io-client"]
  end
  SRV["Node.js + Express + Socket.io<br/>сигналинг • чат • системные события<br/>атомарный лимит 4 • state в памяти"]
  STUN[("Google STUN<br/>stun.l.google.com:19302")]

  ASIO <-->|"SDP / ICE / chat / events"| SRV
  BSIO <-->|"SDP / ICE / chat / events"| SRV
  ARTC <===>|"медиа P2P, DTLS-SRTP"| BRTC
  ARTC -.->|"ICE gathering"| STUN
  BRTC -.->|"ICE gathering"| STUN
```

**Правило инициации оффера (защита от glare).** Join-события сервер обрабатывает строго последовательно (Node однопоточен), поэтому действует детерминированное правило: **«более ранний участник инициирует оффер более позднему»**. На практике: при `user-joined` каждый уже присутствующий участник создаёт оффер новичку, а новичок только отвечает. Так на каждую пару приходится ровно один инициатор — двойных офферов и коллизий не возникает даже при почти одновременном входе двоих.

**Жизненный цикл комнаты.** Комната создаётся лениво при первом `join-room` с данным `roomId` (в т.ч. при входе по новому/угаданному URL). Живёт, пока `participants.size > 0`. При падении до нуля — комната, её id и история чата немедленно удаляются из памяти; повторный вход по тому же id создаёт новую пустую комнату.

---

## 4. Components & Interfaces

### Сервер

| Компонент | Ответственность | Ключевой интерфейс |
|---|---|---|
| `index.ts` (bootstrap) | Поднять Express (раздача собранного клиента + health), создать http(s)-сервер, прицепить Socket.io с CORS-origin | — |
| `RoomManager` | In-memory реестр комнат; `joinRoom`, `leaveRoom`, `getRoom`; **атомарная** проверка лимита | `join(roomId, socketId, name) → {ok, room} | {ok:false, reason}` |
| `Room` | Хранит `participants: Map<socketId,Participant>`, `messages: ChatMessage[]`, `createdAt` | `add/remove/list`, `pushMessage` |
| `Participant` | `socketId`, `displayName` (sanitized), `micEnabled`, `cameraEnabled` | — |
| `socket/handlers` | Маршрутизация Socket.io событий → доменные методы; relay сигналинга 1:1; broadcast чата/событий в комнату | см. раздел 6 |
| `lib/validation` | Валидация имени (≤30, whitelist), текста (непустой, ≤лимит), throttle | `sanitizeName`, `validateMessage` |

### Клиент

| Компонент | Ответственность |
|---|---|
| `StartScreen` | Поле имени (валидация ≤30, без спецсимволов), кнопка «Создать комнату»; при входе по ссылке — тот же экран ввода имени перед подключением |
| `RoomScreen` | Композиция: `VideoGrid` + `ControlBar` + `ChatPanel`/`ParticipantList`; оркеструет хуки |
| `useLocalMedia` | `getUserMedia`, обработка отказа/отсутствия устройств, тумблеры микрофона и камеры (см. §7) |
| `PeerConnectionManager` | По одному `RTCPeerConnection` на удалённого пира; createOffer/answer, ICE, `ontrack`, `replaceTrack`, teardown |
| `socketClient` | Обёртка над `socket.io-client`: типизированные emit/on, обработка `connect_error` |
| `useChat` | Отправка/приём сообщений, история, автоскролл, рендер системных сообщений |
| `usePeers` | Состояние удалённых участников (имена, медиа-флаги), синхронизация с сеткой |
| `VideoTile` | Видео или заглушка-силуэт + имя-оверлей + иконка перечёркнутого микрофона |
| Модалки/баннеры | «Комната заполнена», отказ в доступе, сервер недоступен, нет поддержки WebRTC, жест для autoplay |

---

## 5. Data Model & DB Changes

**БД нет.** Изменений схемы, индексов, миграций — нет. Всё состояние живёт в памяти Node-процесса в `RoomManager`.

```ts
// packages/shared/src/types.ts  (концептуально)
type Participant = {
  socketId: string;        // внутренний ID, в UI не показывается (F-17/30)
  displayName: string;     // sanitized, ≤30, спецсимволы запрещены
  micEnabled: boolean;
  cameraEnabled: boolean;
  joinedAt: number;
};

type ChatMessage = {
  id: string;              // uuid
  kind: 'user' | 'system';
  authorName?: string;     // только для kind='user'
  text: string;            // sanitized
  ts: number;              // серверное время (epoch ms); клиент рендерит HH:MM в локали
};

type Room = {
  id: string;
  participants: Map<string, Participant>;  // ключ — socketId
  messages: ChatMessage[];                 // история текущей жизни комнаты (F-14)
  createdAt: number;
};

// RoomManager
type Rooms = Map<string, Room>;            // ключ — roomId
```

**Заметки.**
- `roomId` генерируется на клиенте при «Создать комнату» (например, `crypto.randomUUID()` или nanoid) и кладётся в URL; сервер id комнаты не «придумывает», а принимает из `join-room`.
- `socketId` (от Socket.io) служит внутренним идентификатором участника (F-30): уникален, в UI не отображается; одинаковые `displayName` в одной комнате допускаются.
- Память освобождается при удалении комнаты — никакого TTL/GC сверх этого не требуется.

---

## 6. API / Contracts (Socket.io)

Единый namespace по умолчанию. Имена событий и payload-типы вынесены в `packages/shared/events.ts`. Сигнальные события (`offer/answer/ice`) — адресные (relay одному `to`); чат, медиа-статус и системные события — broadcast в комнату.

### Client → Server

| Событие | Payload | Ответ (ack) / эффект |
|---|---|---|
| `join-room` | `{ roomId, displayName }` | ack: `{ ok:true, selfId, participants[], messages[] }` **или** `{ ok:false, reason:'ROOM_FULL' \| 'INVALID_NAME' }` |
| `signal-offer` | `{ to, sdp }` | relay → `to` как `signal-offer { from, sdp }` |
| `signal-answer` | `{ to, sdp }` | relay → `to` как `signal-answer { from, sdp }` |
| `signal-ice` | `{ to, candidate }` | relay → `to` как `signal-ice { from, candidate }` |
| `chat-message` | `{ text }` | валидация → broadcast `chat-message` всем в комнате |
| `media-state` | `{ micEnabled, cameraEnabled }` | broadcast `media-state { id, … }` остальным |
| `leave-room` | — | то же, что disconnect (см. ниже) |

### Server → Client

| Событие | Payload |
|---|---|
| `room-joined` *(или в ack join-room)* | `{ selfId, participants:[{id,name,micEnabled,cameraEnabled}], messages:[…] }` |
| `user-joined` | `{ id, name, micEnabled, cameraEnabled }` |
| `user-left` | `{ id }` |
| `signal-offer` / `signal-answer` / `signal-ice` | `{ from, sdp }` / `{ from, sdp }` / `{ from, candidate }` |
| `chat-message` | `{ id, authorName, text, ts }` |
| `system-message` | `{ id, text, ts }`  *(вход/выход; формулировка только «присоединился/покинул»)* |
| `media-state` | `{ id, micEnabled, cameraEnabled }` |
| `server-error` | `{ code, message }` |

**Атомарность лимита (F-05, US-5).** Проверка и вставка выполняются **синхронно внутри одного обработчика `join-room`, без `await` между ними**:

```ts
socket.on('join-room', ({ roomId, displayName }, ack) => {
  const name = sanitizeName(displayName);
  if (!name) return ack({ ok: false, reason: 'INVALID_NAME' });

  const room = rooms.get(roomId) ?? createRoom(roomId);
  // критическая секция — без await, поэтому Node не прерывает её
  if (room.participants.size >= MAX_PARTICIPANTS) {
    return ack({ ok: false, reason: 'ROOM_FULL' });   // 5-й и гонка за слот
  }
  room.participants.set(socket.id, makeParticipant(socket.id, name));
  socket.join(roomId);
  // далее: ack с participants+messages, broadcast user-joined, system-message
});
```

Поскольку Node однопоточен и между `size`-проверкой и `set` нет точек прерывания, две одновременные попытки занять последний слот сериализуются — пройдёт только одна (US-5, «гонка за последний слот»).

**Пример: отправка чата**
```
→ chat-message { text: "  привет  " }
   сервер: trim → "привет" (непустой, ≤лимита) → sanitize → push в room.messages
← chat-message { id:"…", authorName:"Алекс", text:"привет", ts: 1719... }   (всем)
```

---

## 7. Data & Control Flows

### 7.1 Вход в комнату + установка mesh-соединений

```mermaid
sequenceDiagram
  participant N as Новичок
  participant S as Socket.io сервер
  participant E as Существующий участник
  N->>S: join-room { roomId, displayName }
  S->>S: sanitize имени; лимит < 4 ?
  alt комната заполнена
    S-->>N: ack { ok:false, reason: ROOM_FULL }
  else есть слот
    S->>S: add(socketId → participant); socket.join(roomId)
    S-->>N: ack { selfId, participants[], messages[] }
    S->>E: user-joined { id, name, media }
    S->>E: system-message { "{name} присоединился" }
    Note over E: правило: ранний инициирует офер позднему
    E->>E: createOffer → setLocalDescription
    E->>S: signal-offer { to:N, sdp }
    S->>N: signal-offer { from:E, sdp }
    N->>N: setRemoteDescription → createAnswer
    N->>S: signal-answer { to:E, sdp }
    S->>E: signal-answer { from:N, sdp }
    par ICE trickle (двусторонне)
      E->>S: signal-ice { to:N }
      S->>N: signal-ice { from:E }
    and
      N->>S: signal-ice { to:E }
      S->>E: signal-ice { from:N }
    end
    Note over N,E: ontrack → P2P медиа (DTLS-SRTP)
  end
```

### 7.2 Выход / обрыв / удаление комнаты

```mermaid
sequenceDiagram
  participant C as Клиент
  participant S as Сервер
  participant R as Остальные
  C->>S: disconnect (закрытие вкладки / обрыв) или leave-room
  S->>S: remove(socketId) из room.participants
  S->>R: user-left { id }
  S->>R: system-message { "{name} покинул комнату" }
  R->>R: pc[id].close(); убрать плитку id из сетки
  alt participants.size == 0
    S->>S: rooms.delete(roomId)  // id + история чата стираются
  end
```

**Важно (US-11):** обрыв и осознанный выход обрабатываются одинаково — сервер не может их достоверно различить, поэтому системное сообщение всегда «покинул комнату» (формулировку «соединение потеряно» не используем). Авто-реконнект Socket.io для этой логики отключается/игнорируется: возврат — только повторным входом по ссылке.

### 7.3 Тумблеры микрофона и камеры (F-09/F-10, US-7)

- **Микрофон.** `audioTrack.enabled = false` — передача прекращается, устройство не освобождать обязательно (PRD требует лишь прекращения передачи). Затем `media-state { micEnabled:false }` → у остальных на плитке иконка перечёркнутого микрофона.
- **Камера.** Требуется **физически освободить устройство** (лампочка гаснет): `videoTrack.stop()` **и** на каждом `RTCPeerConnection` — `sender.replaceTrack(null)` (без полной ренеготиации). Включение обратно: новый `getUserMedia({video})` → `sender.replaceTrack(newTrack)`. `media-state { cameraEnabled:false }` → у остальных вместо видео заглушка-силуэт + имя.
- **Потеря устройства в звонке.** На дорожке слушаем `track.onended` → переводим соответствующий медиа-флаг в `false`, шлём `media-state`; восстановление — через настройки браузера/ОС (встроенный выбор устройств вне объёма).

---

## 8. Error Handling & Edge Cases

| Сценарий (US / F) | Поведение |
|---|---|
| Пустое/пробельное имя (US-1) | Клиентская + серверная валидация; вход не происходит, подсказка. |
| Имя >30 / спецсимволы (US-1, F-19/38) | Обрезка до 30; whitelist-фильтр; экранирование при рендере. |
| Одинаковые имена (US-1, F-30) | Допустимо; различение по `socketId` (в UI не виден). |
| Комната не существует (US-4, F-05a) | Лениво создаётся новая с тем же id; отдельного состояния «не найдена» нет. |
| 5-й участник / гонка за слот (US-5) | ack `ROOM_FULL`; UI — «Комната заполнена» + кнопка повторить вход. |
| Отказ в доступе к камере/микрофону (US-12, F-33) | Остаёмся в комнате с выключенными устройствами; понятный баннер; не «вылетаем». |
| Нет физических устройств (US-6, F-14) | Входим; соответствующее устройство выключено; для остальных — силуэт/иконка. |
| Сервер недоступен (US-13, F-35) | `socket` `connect_error`/`connect_timeout` → экран «ошибка сервера». |
| Нет поддержки WebRTC (US-13, F-36) | Feature-detect (`RTCPeerConnection`, `getUserMedia`) на загрузке → сообщение. |
| Autoplay-политика (US-13, F-37) | Воспроизведение удалённого аудио/видео после жеста (действие входа / «включить звук»); до жеста — заглушка. |
| STUN недоступен (F-34) | Не валим приложение; часть пар может не соединиться (допустимо, TURN нет). |
| Несколько вкладок (US-11) | Каждая вкладка — отдельный участник, занимает слот. |
| Перезагрузка страницы (US-10) | Считается новым входом (повторный ввод имени; клиент ничего не помнит). |
| XSS в имени/сообщении (F-38/39) | Серверная санитизация + React экранирует текст (никаких `dangerouslySetInnerHTML`). |

---

## 9. Performance & Scalability

- **Mesh-нагрузка.** 4 участника → 6 P2P-соединений; каждый клиент шлёт 3 исходящих видеопотока (upstream — узкое место на слабых аплинках). Это зафиксированная причина лимита 4; потолок битрейта PRD не нормирует.
- **Задержка (US-6).** Цель ≤ 500 мс в локальной сети; в LAN ICE обычно находит host-кандидаты, STUN не критичен.
- **Сервер.** Только сигналинг/чат — нагрузка низкая; `Map`-операции O(1). История чата в памяти ограничена временем жизни комнаты (можно мягко кепнуть размер истории, см. §14).
- **Масштабирование сервера.** Один инстанс монолита (sticky по своей природе, т.к. P2P не зависит от сервера после установки). Горизонтальное масштабирование (несколько Node-инстансов) потребовало бы sticky-sessions + Redis-adapter для Socket.io — **вне объёма**; при рестарте сервера активные комнаты теряются (приемлемо, персистентности нет).

---

## 10. Security & Compliance

- **AuthN/AuthZ — нет** (осознанный компромисс PRD): доступ к комнате по id не ограничивается, вход по угаданному id — штатное поведение.
- **XSS (F-38/39).** Сервер: `sanitizeName` (whitelist) и валидация текста; клиент: рендер только как текст. Имя-оверлей и сообщения никогда не вставляются как HTML.
- **Валидация имени.** ≤30 символов; предлагаемый whitelist — буквы (кириллица + латиница), цифры, пробел и базовая пунктуация (`-`, `.`, `_`); остальное вырезается/экранируется. *(Точный набор — на подтверждение, §14.)*
- **Лимит/флуд сообщений (F-40, Should).** Минимум — запрет пустых/пробельных; рекомендуется лимит длины (напр. 1000 символов) и простой throttle (token-bucket / минимальный интервал между сообщениями).
- **Шифрование медиа.** Штатный **DTLS-SRTP** WebRTC по умолчанию; E2E сверх этого — вне объёма.
- **Транспорт.** HTTPS/WSS обязателен (требование `getUserMedia`); CORS-origin Socket.io ограничить доменом приложения.
- **PII/GDPR.** Персональные данные не собираются и не хранятся (только эфемерное отображаемое имя в памяти) — комплаенс-обязательств по хранению нет.

---

## 11. Testing Strategy

- **Unit (сервер).** `RoomManager`: лимит 4 и гонка за слот, ленивое создание/удаление комнаты, история для позднего входа; `sanitizeName`/`validateMessage` (граничные: 30 символов, спецсимволы, пустое/пробелы, длинный текст).
- **Unit (клиент).** `time-format` (HH:MM локали), валидация имени, редьюсеры состояния пиров/чата.
- **Integration (Socket.io).** Тест-харнесс на `socket.io-client`: join → ack с participants+messages; 5-й → `ROOM_FULL`; одновременный вход двоих на 1 слот; chat broadcast; `media-state`; disconnect → `user-left` + system-message; удаление комнаты при выходе последнего.
- **E2E (Playwright, мульти-контекст).** Несколько браузер-контекстов с фейковыми устройствами (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`): сетка 2×2 рендерится; чат виден всем; тумблеры микрофона/камеры меняют индикаторы; «Комната заполнена»; выход убирает плитку; поздний вход видит историю.
- **Manual / cross-browser.** Chrome/Firefox/Edge 100+; отказ в доступе к устройствам; autoplay-жест; «сервер недоступен» (остановленный бэкенд); старый браузер без WebRTC.
- **Цели покрытия.** Доменная логика сервера (RoomManager, валидация) — ориентир ≥ 90%; критические клиентские хуки — ключевые пути покрыты unit + E2E.

---

## 12. Deployment & Migration Plan

- **Сборка.** Монорепа (npm/pnpm workspaces). Multi-stage Docker: stage build клиента (`vite build`) → артефакт `dist`; сервер собирается отдельно; финальный образ запускает Node, который раздаёт статику клиента и поднимает Socket.io.
- **Топология контейнеров.** Вариант A (просто): один контейнер `server` раздаёт и API/WS, и собранный клиент. Вариант B: `nginx`/`Caddy` для статики + reverse-proxy на `server` для `/socket.io`. *(Выбор — §14.)*
- **HTTPS/WSS.** TLS терминируется reverse-proxy (Caddy с авто-сертификатом / nginx) либо на самом Node; в dev достаточно `localhost` (защищённый контекст).
- **Конфигурация (env).** `PORT`, `CLIENT_ORIGIN` (CORS), `STUN_URLS` (по умолчанию `stun:stun.l.google.com:19302`), `NODE_ENV`. Клиент получает STUN-конфиг из `packages/shared` или env при сборке.
- **Миграции — нет** (БД отсутствует). **Feature-flags — не требуются.** **Rollback** — откат образа на предыдущий тег; активные звонки прервутся (приемлемо).

---

## 13. Risks & Mitigations

| Риск | Митигация |
|---|---|
| Upstream-bandwidth при mesh на слабых сетях (3 исходящих потока) | Лимит 4 зафиксирован; битрейт можно ограничить через `RTCRtpSender.setParameters` (опционально). |
| Строгий NAT без TURN — часть пар не соединится | Принято PRD; приложение не падает, остальные пары работают; TURN — будущее улучшение. |
| Glare/коллизии офферов в mesh | Детерминированное правило «ранний → офер позднему» + сериализация join на сервере; при необходимости — perfect-negotiation (polite/impolite по сравнению id). |
| Освобождение камеры (лампочка) не срабатывает при простом `enabled=false` | Явно `videoTrack.stop()` + `replaceTrack(null)`; покрыть E2E/manual. |
| Потеря комнат при рестарте сервера | Принято (нет персистентности); деплой в окна низкой нагрузки. |
| Autoplay блокирует удалённое аудио | Жест пользователя на входе; до жеста — «включить звук». |
| Дрейф контрактов клиент↔сервер | Единые типы/имена событий в `packages/shared`. |

---

## 14. Open Questions / TBD

1. **TBD:** Точный whitelist допустимых символов имени (предложено: буквы кир/лат, цифры, пробел, `-._`) — подтвердить с продуктом.
2. **TBD:** Конкретные значения лимита длины сообщения и параметров throttle (F-40, Should) — предложено 1000 символов + token-bucket; согласовать.
3. **TBD:** Топология деплоя — один контейнер (server раздаёт статику) против связки reverse-proxy + статика; и способ терминации TLS в проде.
4. **TBD:** Мягкий потолок размера истории чата в памяти на комнату (защита от разрастания при долгой сессии) — нужен ли и какой.
5. **TBD:** Использовать ли perfect-negotiation вместо простого правила инициатора (надёжнее при будущих изменениях), или достаточно текущего детерминированного правила для N≤4.
