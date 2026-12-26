// Проекты и заказы: обзор папок, создание нового заказа по структуре «одна папка = один заказ».

import { existsSync, readdirSync, statSync, mkdirSync, writeFileSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { ValidationError, toPosixRel } from './paths.mjs'
import { findShotlistName, readShotlist, makeShotlistStub, summarize } from './shotlist.mjs'
import { readActivity } from './activity.mjs'
import { getService } from './services.mjs'

const SERVICE_DIRS = new Set(['инструменты', 'материалы', 'методички', 'Заказы'])
const ORDER_SUBDIRS = ['кадры', 'клипы', 'музыка', 'голос', 'промпты', 'экспорт']
const ORDER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/
const MAX_TITLE = 120

function listDirs(parent) {
  if (!existsSync(parent)) return []
  try {
    return readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, 'ru'))
  } catch {
    return []
  }
}

function resolveKind(value, fallback) {
  return value === 'order' || value === 'project' ? value : fallback
}

function shotlistSummary(folder, fallbackKind) {
  if (!findShotlistName(folder)) return null
  try {
    const { data, fileName, summary } = readShotlist(folder)
    return {
      ok: true,
      fileName,
      title: typeof data.project === 'string' ? data.project : '',
      kind: resolveKind(data.kind, fallbackKind),
      service: getService(data.service)?.id || null,
      agentTask: data.agentTask && typeof data.agentTask === 'object' ? data.agentTask : null,
      summary,
      updatedAt: statSync(join(folder, fileName)).mtime.toISOString(),
      lastEdit: readActivity(folder)[0] || null,
    }
  } catch (error) {
    return { ok: false, error: error.message, summary: null, kind: fallbackKind, updatedAt: null, lastEdit: null }
  }
}

export function listProjects(root) {
  const projects = []
  const orders = []
  for (const name of listDirs(root)) {
    if (SERVICE_DIRS.has(name)) continue
    const abs = join(root, name)
    if (!existsSync(join(abs, 'README.md')) && !findShotlistName(abs) && !explicitProjectDir(abs)) continue
    const shot = shotlistSummary(abs, 'project')
    if (!shot) continue
    const kind = shot.ok ? shot.kind : 'project'
    const item = { kind, rel: name, name, title: shot.title || name, shotlist: shot }
    if (kind === 'order') orders.push(item)
    else projects.push(item)
  }

  for (const id of listDirs(join(root, 'Заказы'))) {
    const abs = join(root, 'Заказы', id)
    const shot = shotlistSummary(abs, 'order')
    const kind = shot?.ok ? shot.kind : 'order'
    const item = {
      kind,
      rel: toPosixRel(root, abs),
      name: id,
      title: shot?.title || id,
      shotlist: shot,
      hasPlan: existsSync(join(abs, 'план.md')),
    }
    if (kind === 'order') orders.push(item)
    else projects.push(item)
  }
  return { projects, orders }
}

function explicitProjectDir(abs) {
  return ['превиз.md', 'РАСКАДРОВКА-словами.md'].some((name) => existsSync(join(abs, name)))
}

function assertOrderId(id) {
  const clean = typeof id === 'string' ? id.trim() : ''
  if (!ORDER_ID_RE.test(clean) || clean.includes('..') || clean.endsWith('.')) {
    throw new ValidationError('ID заказа: латиница/цифры, до 48 символов; пример 2026-12-20-01')
  }
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean)) throw new ValidationError('ID заказа зарезервирован Windows')
  return clean
}

function fillPlan(template, id, title) {
  const firstLine = template.split(/\r?\n/, 1)[0]
  const heading = `# План заказа ${id}${title ? ' — ' + title : ''}`
  let text = template.startsWith(firstLine) ? heading + template.slice(firstLine.length) : heading + '\n\n' + template
  text = text.replace('- **ID / проект:**', `- **ID / проект:** ${id}${title ? ' — ' + title : ''}`)
  return text
}

export function createOrder(root, input) {
  const id = assertOrderId(input?.id)
  const title = typeof input?.title === 'string' ? input.title.trim() : ''
  if (title.length > MAX_TITLE) throw new ValidationError(`название заказа — до ${MAX_TITLE} символов`)
  const rawService = input?.service
  const service = rawService === null || rawService === undefined || rawService === '' ? null : getService(rawService)
  if (rawService !== null && rawService !== undefined && rawService !== '' && !service) {
    throw new ValidationError('услуга: неизвестный код (доступны: ad, v1–v6)')
  }

  const ordersRoot = join(root, 'Заказы')
  mkdirSync(ordersRoot, { recursive: true })
  const orderAbs = join(ordersRoot, id)
  if (existsSync(orderAbs)) throw new ValidationError(`заказ ${id} уже существует`)

  const templatePath = join(root, 'методички', 'ПЛАН-ЗАКАЗА.md')
  if (!existsSync(templatePath)) throw new ValidationError('не найден шаблон методички ПЛАН-ЗАКАЗА.md')
  const template = readFileSync(templatePath, 'utf8')

  mkdirSync(orderAbs)
  for (const dir of ORDER_SUBDIRS) mkdirSync(join(orderAbs, dir))

  const today = new Date().toISOString().slice(0, 10)
  const readme = [
    `# Заказ ${id} — ${title || 'без названия'}`,
    '',
    'Статус: черновик',
    `Создан: ${today} (AI Video Maker)`,
    ...(service ? [`Услуга: ${service.code} · ${service.label} · ${service.format} · ${service.durationsText}`, ''] : []),
    '- Бриф и ТЗ: путь к ТЗ агентства или входящим — вписать сюда',
    '- План: `план.md` (шаблон A–F)',
    '- Кадры: `шотлист.json` (правится в AI Video Maker)',
    '- Папки: кадры, клипы, музыка, голос, промпты, экспорт',
    '',
    'Перед сдачей: `vision-check` по доставленному файлу + `ffprobe` + громкость −14 LUFS,',
    'пик ≤ −1,5 dBTP; титры и логотипы в y 360–1420, пусто в нижних 500 px и правых 120 px.',
    '',
  ].join('\n')

  try {
    writeFileSync(join(orderAbs, 'README.md'), readme, 'utf8')
    writeFileSync(join(orderAbs, 'план.md'), fillPlan(template, id, title), 'utf8')
    const stub = makeShotlistStub(title ? `${title} (${id})` : id)
    stub.kind = 'order'
    if (service) {
      stub.service = service.id
      stub.targetDuration = service.defaultDuration
    }
    writeFileSync(join(orderAbs, 'шотлист.json'), JSON.stringify(stub, null, 2) + '\n', 'utf8')
  } catch (error) {
    throw new Error(`не удалось записать файлы заказа: ${error.message}`)
  }

  return {
    rel: toPosixRel(root, orderAbs), id, title, summary: summarize({ shots: [] }),
    targetDuration: service ? service.defaultDuration : null, kind: 'order', service: service ? service.id : null,
  }
}

// Мягкое удаление: заказ целиком переносится в Заказы\.корзина\<ID> — <время>, откуда его можно вернуть руками.
export function deleteOrder(root, rel) {
  if (typeof rel !== 'string') throw new ValidationError('не указан заказ')
  const parts = rel.trim().replace(/\\/g, '/').split('/')
  if (parts.length !== 2 || parts[0] !== 'Заказы') {
    throw new ValidationError('удалять можно только заказы из «Заказы\\<ID>»')
  }
  const id = assertOrderId(parts[1])
  const orderAbs = join(root, 'Заказы', id)
  if (!existsSync(orderAbs) || !statSync(orderAbs).isDirectory()) throw new ValidationError(`заказ ${id} не найден`)
  const trashRoot = join(root, 'Заказы', '.корзина')
  mkdirSync(trashRoot, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let target = join(trashRoot, `${id} — ${stamp}`)
  for (let n = 2; existsSync(target); n += 1) target = join(trashRoot, `${id} — ${stamp} (${n})`)
  try {
    renameSync(orderAbs, target)
  } catch (error) {
    throw new Error(`не удалось перенести заказ в корзину: ${error.message}`)
  }
  return { id, movedTo: toPosixRel(root, target) }
}
