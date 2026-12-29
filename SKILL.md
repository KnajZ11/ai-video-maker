---
name: ai-video-maker
description: Когда нужно посмотреть проект, выбрать услугу ИИ-видео и её бюджет генераций, поправить шот-лист, откатить или повторить правку в локальном AI Video Maker через CLI pult-edit.mjs (пара «пульт + чат»). Не для обычного чтения файлов и не для генерации видео.
---

# AI Video Maker — CLI для агента

Пульт работает локально на `127.0.0.1:4318`. Перед командами сервер должен быть запущен
(ярлык «AI Video Maker» или `node server.mjs` в папке `studio`). Все пути проектов — относительно
папки `ИИ -контент`, например `Заказы/2026-12-24-01` или `Е36 серпантин`.

## Команды

```bash
node pult-edit.mjs preview "<проект>" [--json]              # сводка, готовность, услуга и бюджет генераций
node pult-edit.mjs revision "<проект>" [--json]             # текущая ревизия и последняя правка
node pult-edit.mjs history "<проект>" [--limit 10] [--json] # лента правок, новые сверху
node pult-edit.mjs patch "<проект>" <patch.json|-> [--json] # точечная правка с ревизией
node pult-edit.mjs undo "<проект>" [--json]                 # откатить последнюю правку
node pult-edit.mjs redo "<проект>" [--json]                 # повторить отменённую правку
node pult-edit.mjs --version [--json]                       # версия приложения и дата обновления (без сервера)
node pult-edit.mjs --help
```

Адрес сервера — `AVM_URL` или `PULT_URL` (по умолчанию `http://127.0.0.1:4318`).

## Формат patch

```json
{
  "shotEdits": [{ "id": "1", "set": { "title": "Новый хук", "shotType": "wide" } }],
  "addShots": [{ "id": "5", "title": "Вставка", "duration": 1.5 }],
  "removeShotIds": ["4"],
  "settings": { "project": "Название", "kind": "order", "stylePreset": "photo", "targetDuration": 30, "service": "v2" }
}
```

Поля кадра: `title`, `duration`, `idea`, `status`, `block`, `shotType`, `promptFrame`,
`promptBoard`, `promptVideo`, `endsOn`, `photos`, `files`. Настройки: `project`, `kind`, `stylePreset`,
`targetDuration`, `service` (коды `ad`, `v1`–`v6`; регистр не важен, `null` убирает услугу).
`expectedRevision` можно не указывать — CLI сам берёт текущую ревизию.

## Правила работы

- `--json` на любой команде даёт машинный JSON; ошибки тоже JSON в stderr:
  `{ "ok": false, "error": { "message", "status", "data" } }`, код выхода 1.
- `GET /api/project` отдаёт ещё `tasks` — последние файлы из `задания\`; содержимое по
  `GET /api/task?rel=<проект>&name=<файл.md>`. Изменения — только через `PATCH`/`PUT`.
- Новые поля `GET /api/project`: `assets` (файлы папки проекта), `reviews` (заметки ревью),
  `generations` (журнал фактических генераций и `summary`). Агент может писать заметки ревью
  (`POST /api/reviews?rel=<проект>` с `{ shotId, text }`, закрыть — `PATCH` с `{ id, resolved }`),
  вести журнал генераций (`POST /api/generations?rel=<проект>` с `{ kind, shotId?, model, tokens, note }`),
  брать план в Markdown (`GET /api/export?rel=<проект>&format=md`) и проверять видео по профилю
  услуги (`POST /api/qa` с `{ rel, profile: "v1".."v6" | "reel" }`). Примеры готовых видео —
  `POST /api/examples?rel=<проект>` и `POST /api/examples/use` с `{ id, orderId, title }`.
- Заявка «Разбор референса» — `POST /api/reference-request?rel=<проект>` с `{ ref, note }`
  (`ref` — путь к видео в папке проекта или `http(s)`-ссылка): создаёт
  `задания\<время> — Разбор референса.md`, шот-лист и статусы не меняет; процесс —
  `video-agent/references/reference-breakdown.md`.
- `409` / `data.code = "conflict"` значит, что файл уже изменили (владелец или другое окно).
  Не перезаписывай вслепую: сначала `preview`/`revision`, затем повтори правку на свежей ревизии.
- `undo`/`redo` работают по снимкам в `история-версий` и `повтор-версий` (до 30, новая правка
  очищает повтор). Откат возвращает шот-лист; `промпты/план-сборки.md` — производный файл,
  он остаётся со своим `.bak`.
- Услуги (`ad`, `v1`–`v6`) и их бюджеты генераций — в `lib/services.mjs` и
  `ИИ -контент\методички\ИИ-ВИДЕО-УСЛУГИ.md`: локальный слой сначала, ИИ только на утверждённые
  сцены в пределах бюджета; если `preview` показывает превышение — часть кадров переводится в
  локальный слой (графика, титры, фото, 2.5D). Задание агенту по услуге — тип `service`.
- Не править шот-лист напрямую в обход ревизий и не запускать платные сервисы: пульт только
  хранит план, промпты и задания. Задания и черновики агент забирает из `задания/`.
- Версия студии — `lib/version.mjs` (`APP_VERSION`, `APP_UPDATED`), её отдают `GET /api/health`
  и `pult-edit.mjs --version`. В сайдбаре — кнопка «О приложении · v<версия>» и строка
  «Разработчик: A. Radivilko · @wild_cat_works»; окно «О приложении» показывает версию, дату и
  две ссылки Instagram (`@andreiradivilko`, `@wild_cat_works`). При любом обновлении студии
  поднимай версию по semver и в том же
  коммите меняй `CHANGELOG.md`, `public/sw.js` (`avm-shell-<версия>`) и строку «Текущая версия»
  в `README.md`; иначе `test/version.test.mjs` упадёт.
- Посты, заказы и чужие папки вне `ИИ -контент` не трогать. Секреты и токены не писать.
