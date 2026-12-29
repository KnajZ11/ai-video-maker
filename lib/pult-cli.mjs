// CLI агента для AI Video Maker: точечные правки, превью готовности, история, откат и повтор.
// Модуль отделён от pult-edit.mjs, чтобы команды и вывод проверялись тестами без запуска сервера.

import { readFileSync } from 'node:fs'
import { getService, servicePlan } from './services.mjs'
import { APP_NAME, APP_UPDATED, APP_VERSION, versionInfo } from './version.mjs'

export const DEFAULT_BASE = 'http://127.0.0.1:4318'
const READY_STATUSES = new Set(['готов', 'принято'])
const ACTOR_LABEL = { owner: 'владелец', agent: 'агент', pult: 'AI Video Maker' }

export const HELP = `AI Video Maker ${APP_VERSION} — CLI агента (локальный сервер 127.0.0.1:4318)

Команды:
  node pult-edit.mjs preview "<проект>" [--json]            сводка и готовность конвейера
  node pult-edit.mjs revision "<проект>" [--json]           текущая ревизия и последняя правка
  node pult-edit.mjs history "<проект>" [--limit 10] [--json]  лента правок
  node pult-edit.mjs patch "<проект>" <patch.json|-> [--json]  точечная правка с ревизией
  node pult-edit.mjs undo "<проект>" [--json]               откатить последнюю правку шот-листа
  node pult-edit.mjs redo "<проект>" [--json]               повторить отменённую правку
  node pult-edit.mjs --version                              версия приложения и дата обновления
  node pult-edit.mjs --help                                 эта справка

Флаги: --json — машинный JSON (ошибки тоже JSON), --limit N — сколько событий истории (1–100).
Адрес сервера: AVM_URL или PULT_URL, по умолчанию ${DEFAULT_BASE}.
Формат patch: { "shotEdits": [{ "id": "1", "set": { ... } }], "addShots": [...], "removeShotIds": [...],
  "settings": { "project": "...", "kind": "order|project", "stylePreset": "...", "targetDuration": 30, "service": "ad|v1…v6" } }.
Услуги: ad (реклама 20/40/60 с), v1–v6; preview показывает услугу и бюджет генераций.
Поля кадра: title, duration, idea, status, block, shotType, promptFrame, promptBoard, promptVideo, endsOn, photos, files.
Без expectedRevision CLI сам берёт текущую ревизию; конфликт 409 не перезаписывает файл.`

export class CliError extends Error {
  constructor(message, status = null, details = null) {
    super(message)
    this.name = 'CliError'
    this.status = status
    this.details = details
  }
}

export function parseArgs(argv) {
  const flags = { json: false, help: false, version: false, limit: 10 }
  const positional = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--json') flags.json = true
    else if (arg === '--help' || arg === '-h') flags.help = true
    else if (arg === '--version' || arg === '-v' || arg === '-V') flags.version = true
    else if (arg === '--limit') {
      const value = argv[index + 1]
      index += 1
      flags.limit = parseLimit(value)
    } else if (arg.startsWith('--limit=')) {
      flags.limit = parseLimit(arg.slice('--limit='.length))
    } else if (arg.startsWith('-') && arg !== '-') {
      throw new CliError(`неизвестный флаг «${arg}» (см. --help)`)
    } else {
      positional.push(arg)
    }
  }
  return { command: positional[0] || '', args: positional.slice(1), flags }
}

function parseLimit(value) {
  const limit = Number(value)
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new CliError('--limit: нужно целое от 1 до 100')
  return limit
}

function requireProject(command, args) {
  if (!args[0]) throw new CliError(`${command}: укажи проект, например "Заказы/2026-12-24-01"`)
  return args[0]
}

async function requestJson(base, fetchImpl, path, options = {}) {
  const url = base.replace(/\/+$/, '') + path
  let response
  try {
    response = await fetchImpl(url, options)
  } catch (error) {
    throw new CliError(`не удалось подключиться к AI Video Maker (${url}): ${error.message}. Сервер запущен?`)
  }
  let body = null
  const text = await response.text()
  if (text) {
    try { body = JSON.parse(text) } catch { body = null }
  }
  if (!response.ok) throw new CliError(body?.error || `ошибка сервера ${response.status}`, response.status, body)
  return body
}

function actorLabel(actor) {
  return ACTOR_LABEL[actor] || actor || '—'
}

function shortIds(shots, limit = 6) {
  const ids = shots.slice(0, limit).map((shot) => '#' + shot.id).join(', ')
  return shots.length > limit ? `${ids} и ещё ${shots.length - limit}` : ids
}

export function readinessSummary(project) {
  const shots = Array.isArray(project?.shots) ? project.shots : []
  const total = shots.length
  const hasIdea = (shot) => Boolean(String(shot.idea ?? shot.prompt ?? '').trim())
  const hasPrompts = (shot) => Boolean(shot.promptFrame || shot.prompt) && Boolean(shot.promptVideo)
  const noIdea = shots.filter((shot) => !hasIdea(shot))
  const noAngle = shots.filter((shot) => !shot.shotType)
  const noPrompts = shots.filter((shot) => !hasPrompts(shot))
  const ready = shots.filter((shot) => READY_STATUSES.has(shot.status)).length
  let next = 'все кадры готовы — проверь итоговый файл в приёмке'
  if (!total) next = 'добавь первый кадр'
  else if (noIdea.length) next = `заполни «Как я представляю»: ${shortIds(noIdea)}`
  else if (noAngle.length) next = `выбери ракурс: ${shortIds(noAngle)}`
  else if (noPrompts.length) next = `собери промпты: у ${noPrompts.length} кадр(ов) нет пары`
  else if (ready < total) next = `отметь готовность (${ready} из ${total}) или отдай задание агенту`
  return {
    total,
    ideas: total - noIdea.length,
    angles: total - noAngle.length,
    prompts: total - noPrompts.length,
    ready,
    next,
  }
}

function plural(n, one, few, many) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

export function formatPreview(rel, project) {
  const summary = project.summary || {}
  const readiness = readinessSummary(project)
  const kind = project.kind === 'order' ? 'заказ' : 'проект'
  const service = getService(project.service)
  const target = project.targetDuration !== null && project.targetDuration !== undefined
    ? ` · цель ${project.targetDuration} с`
    : ''
  const tier = service ? service.durationsText : (summary.inTier ? 'в допуске 20–60 с' : 'вне допуска 20–60 с')
  const statuses = Object.entries(summary.byStatus || {})
    .map(([status, count]) => `${status} — ${count}`)
    .join(', ')
  const lines = [
    `Проект: ${project.project || rel} (${kind})`,
    `Ревизия: ${project.revision} · изменён ${project.updatedAt}`,
  ]
  if (service) {
    const plan = servicePlan(service.id, project.targetDuration, project.shots)
    const budgetState = plan.within
      ? 'в бюджете'
      : `сверх бюджета: −${plan.over.images} ${plural(plan.over.images, 'мастер-кадр', 'мастер-кадра', 'мастер-кадров')}, −${plan.over.clips} видео — часть кадров сделать локально`
    const budgetImages = plan.budget.images === 0
      ? '0 мастер-кадров (фото клиента)'
      : `до ${plan.budget.images} ${plural(plan.budget.images, 'мастер-кадра', 'мастер-кадров', 'мастер-кадров')}`
    lines.push(`Услуга: ${service.code} · ${service.label} · ${service.format} · ${service.durationsText}`)
    lines.push(`Бюджет генераций: ${budgetImages} + до ${plan.budget.clips} ИИ-видео; если все кадры через ИИ — ${plan.planned.images}+${plan.planned.clips} (${budgetState})`)
  }
  lines.push(
    `Кадров: ${readiness.total} · ${summary.totalDuration ?? 0} с${target} · ${tier}`,
    `Конвейер: описания ${readiness.ideas}/${readiness.total} · ракурсы ${readiness.angles}/${readiness.total} · промпты ${readiness.prompts}/${readiness.total} · готово ${readiness.ready}/${readiness.total}`,
    `Статусы: ${statuses || '—'}`,
    `Следующий шаг: ${readiness.next}`,
  )
  if (project.lastEdit) {
    lines.push(`Последняя правка: ${actorLabel(project.lastEdit.actor)} · ${project.lastEdit.summary || '—'}`)
  }
  return lines.join('\n')
}

export function formatRevision(rel, head) {
  const lines = [
    `Проект: ${rel}`,
    `Ревизия: ${head.revision} · изменён ${head.updatedAt}`,
  ]
  if (head.lastEdit) lines.push(`Последняя правка: ${actorLabel(head.lastEdit.actor)} · ${head.lastEdit.summary || '—'}`)
  return lines.join('\n')
}

export function formatHistory(rel, events, limit) {
  const shown = events.slice(0, limit)
  if (!shown.length) return `История правок: ${rel} — пока пусто.`
  const lines = [`История правок: ${rel} (${shown.length} из ${events.length})`]
  for (const event of shown) {
    const time = String(event.at || '').slice(0, 16).replace('T', ' ')
    lines.push(`${time} UTC · ${actorLabel(event.actor)} · ${event.summary || '—'}`)
  }
  return lines.join('\n')
}

async function readPatch(file, io) {
  if (!file) throw new CliError('patch: нужен файл патча или - для JSON из stdin')
  let raw
  try {
    raw = file === '-' ? (io.readStdin || (() => readFileSync(0, 'utf8')))() : readFileSync(file, 'utf8')
  } catch (error) {
    throw new CliError(`не читается файл патча «${file}»: ${error.message}`)
  }
  let patch
  try { patch = JSON.parse(raw.replace(/^\uFEFF/, '')) } catch (error) { throw new CliError(`патч — не JSON: ${error.message}`) }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new CliError('патч должен быть JSON-объектом')
  return patch
}

function revisionPath(rel) {
  return '/api/revision?rel=' + encodeURIComponent(rel)
}

async function runCommand(command, args, flags, context) {
  const { base, fetchImpl, io } = context
  if (command === 'preview') {
    const rel = requireProject(command, args)
    const project = await requestJson(base, fetchImpl, '/api/project?rel=' + encodeURIComponent(rel))
    io.stdout(flags.json ? JSON.stringify(project) : formatPreview(rel, project))
    return 0
  }
  if (command === 'revision') {
    const rel = requireProject(command, args)
    const head = await requestJson(base, fetchImpl, revisionPath(rel))
    io.stdout(flags.json ? JSON.stringify({ rel, ...head }) : formatRevision(rel, head))
    return 0
  }
  if (command === 'history') {
    const rel = requireProject(command, args)
    const result = await requestJson(base, fetchImpl, '/api/activity?rel=' + encodeURIComponent(rel))
    const events = Array.isArray(result?.events) ? result.events : []
    if (!flags.json) io.stdout(formatHistory(rel, events, flags.limit))
    else io.stdout(JSON.stringify({ rel, total: events.length, events: events.slice(0, flags.limit) }))
    return 0
  }
  if (command === 'patch') {
    const rel = requireProject(command, args)
    const patch = await readPatch(args[1], io)
    if (!patch.expectedRevision) {
      const head = await requestJson(base, fetchImpl, revisionPath(rel))
      patch.expectedRevision = head.revision
    }
    const result = await requestJson(base, fetchImpl, '/api/project?rel=' + encodeURIComponent(rel), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Studio-Actor': 'agent' },
      body: JSON.stringify(patch),
    })
    io.stdout(flags.json ? JSON.stringify(result) : `OK ${rel} · ревизия ${result.revision} · ${result.text}`)
    return 0
  }
  if (command === 'undo' || command === 'redo') {
    const rel = requireProject(command, args)
    const head = await requestJson(base, fetchImpl, revisionPath(rel))
    const result = await requestJson(base, fetchImpl, `/api/project/${command}?rel=` + encodeURIComponent(rel), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Studio-Actor': 'agent' },
      body: JSON.stringify({ expectedRevision: head.revision }),
    })
    const label = command === 'undo' ? 'откат' : 'повтор'
    io.stdout(flags.json ? JSON.stringify(result) : `OK ${rel} · ${label} · ревизия ${result.revision} · ${result.text}`)
    return 0
  }
  throw new CliError(`неизвестная команда «${command}» (см. --help)`)
}

export async function runCli(argv, io = {}) {
  const base = io.base || process.env.AVM_URL || process.env.PULT_URL || DEFAULT_BASE
  const fetchImpl = io.fetchImpl || fetch
  const stdout = io.stdout || ((line) => console.log(line))
  const stderr = io.stderr || ((line) => console.error(line))
  let jsonMode = argv.includes('--json')
  try {
    const parsed = parseArgs(argv)
    jsonMode = parsed.flags.json
    if (parsed.flags.help || parsed.command === 'help') {
      stdout(HELP)
      return 0
    }
    if (parsed.flags.version || parsed.command === 'version') {
      stdout(parsed.flags.json ? JSON.stringify(versionInfo()) : `${APP_NAME} ${APP_VERSION} · обновлено ${APP_UPDATED}`)
      return 0
    }
    if (!parsed.command) throw new CliError('не указана команда (см. --help)')
    return await runCommand(parsed.command, parsed.args, parsed.flags, { base, fetchImpl, io: { ...io, stdout } })
  } catch (error) {
    const status = error.status || null
    const details = error.details ?? null
    if (jsonMode) {
      stderr(JSON.stringify({ ok: false, error: { message: error.message, status, data: details } }))
    } else {
      stderr(`Ошибка${status ? ' ' + status : ''}: ${error.message}`)
    }
    return 1
  }
}
