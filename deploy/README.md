# Deploy

Деплой-конфигурация видеочата. Два независимых compose-файла поверх общего
корневого [`Dockerfile`](../Dockerfile).

| Файл | Назначение | TLS | Перезапуск |
|------|------------|-----|------------|
| `docker-compose.dev.yml` | Разработка с hot-reload (server + web отдельно) | нет (localhost) | `unless-stopped` |
| `docker-compose.local.yml` | Проверка прод-сборки на localhost | нет (localhost — защищённый контекст) | `no` |
| `docker-compose.prod.yml` | Боевое развёртывание за Caddy | авто-HTTPS (Let's Encrypt) | `unless-stopped` |

Все команды запускаются **из корня репозитория**.

> Корневой [`docker-compose.yml`](../docker-compose.yml) намеренно оставлен как
> «быстрый дефолт» (`docker compose up`, TLS — через `--profile tls`). Для явного
> выбора режима используйте файлы из этой папки.

## Разработка (hot-reload)

Два контейнера с монтированием исходников: `server` (tsx watch, :3000) и `web`
(Vite dev, :5173). Vite проксирует `/socket.io` и `/health` на `server` по
DNS-имени compose-сети (через `DEV_SERVER_PROXY`).

```bash
docker compose -f deploy/docker-compose.dev.yml up
# → http://localhost:5173
```

- `node_modules` хранятся в именованных томах (а не на хосте) — платформенные
  бинарники собираются под Linux-контейнер. Первый старт ставит зависимости и
  собирает `shared` — это занимает время.
- `web` ждёт сборки `packages/shared/dist` сервером, затем стартует Vite.
- Слежение за файлами включено через `CHOKIDAR_USEPOLLING=true`. На Windows для
  стабильного hot-reload через bind-mount это обязательно; если правки всё равно
  не подхватываются — держите репозиторий в файловой системе WSL2.
- Полная переустановка зависимостей: `down -v` (удалит тома `*_node_modules`).

## Локально (прод-сборка)

```bash
docker compose -f deploy/docker-compose.local.yml up --build
# → http://localhost:3000
```

`getUserMedia`/WebRTC работают без сертификата, потому что `localhost` —
защищённый контекст.

## Продакшн

1. Подготовьте окружение:
   ```bash
   cp deploy/.env.example deploy/.env
   # отредактируйте CLIENT_ORIGIN
   ```
2. В [`Caddyfile`](Caddyfile) замените `your-domain.example` на реальный домен
   (A-запись должна указывать на сервер, порты 80/443 открыты).
3. Запустите:
   ```bash
   docker compose -f deploy/docker-compose.prod.yml up -d --build
   ```

Обновление после `git pull` — та же команда `up -d --build`.

```bash
docker compose -f deploy/docker-compose.prod.yml logs -f   # логи
docker compose -f deploy/docker-compose.prod.yml down       # остановить
```

## Переменные окружения

| Переменная | Где | Значение |
|------------|-----|----------|
| `PORT` | оба | `3000` (фиксировано) |
| `NODE_ENV` | оба | `production` |
| `CLIENT_ORIGIN` | prod → `deploy/.env` | публичный `https://`-адрес; локально `*` |

Конфигурация клиента (STUN и пр.) задаётся **на этапе сборки** через `VITE_*` —
см. корневой [`.env.example`](../.env.example).
