// Задание агенту из AI Video Maker: файл задания в папке проекта и метка «в работе» у кадров.

import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist, saveShotlist } from './shotlist.mjs'
import { getStyle, inferStylePreset } from './styles.mjs'
import { effectiveIdea } from './plan-builder.mjs'
import { getShotType, shotTypeLine } from './shot-types.mjs'
import { getService, serviceBudget } from './services.mjs'

const TASKS_DIR = 'задания'
const WORK_STATUS = 'в работе'

export const TASK_TYPES = {
  blender3d: {
    id: 'blender3d',
    title: '3D в Blender',
    slug: 'blender-3d',
    what: [
      'Собрать сцену и болванку в Blender по кадрам шот-листа: камеры по `ШАБЛОН-КАМЕР.md`, движение, тайминг.',
      'Отрендерить playblast и показать на утверждение; после утверждения — стилевой кадр или оживление, либо финальный рендер Blender.',
    ],
  },
  'master-frames': {
    id: 'master-frames',
    title: 'Мастер-кадры',
    slug: 'master-frames',
    what: [
      'Сделать мастер-кадр-раскадровку на каждый кадр: лист «большой ключевой кадр + 3–5 панелей фаз одного движения» по «Промпту раскадровки плана» (promptBoard), плюс отдельные чистые кадры 9:16 — старт по «Промпту мастер-кадра» (promptFrame) и финал по «Финальному кадру (ENDS ON)».',
      'Лист раскадровки — для согласования, в Kling/видеогенератор его не отправлять: в Keyframes идут отдельные чистые старт и финал. Если промпты пусты — собрать из описания и фото; результаты сложить в `кадры/мастер-кадры` и проверить логотип и текст глазами.',
    ],
  },
  service: {
    id: 'service',
    title: 'По услуге',
    slug: 'usluga',
    what: [],
  },
}

function plural(n, one, few, many) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

function budgetText(budget) {
  const images = budget.images === 0
    ? '0 мастер-кадров (фото клиента)'
    : `до ${budget.images} ${plural(budget.images, 'мастер-кадра', 'мастер-кадров', 'мастер-кадров')}`
  const tier = budget.upTo ? ` · расчёт на ${budget.upTo} с` : ''
  return `${images} + до ${budget.clips} ИИ-видео${tier}`
}

function pad2(value) {
  return String(value).padStart(2, '0')
}

export function fileStamp(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`
}

export function humanStamp(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

function fmtSec(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return String(Math.round(n * 100) / 100)
}

function buildTaskText({ def, data, rel, shots, createdAtHuman, planExists }) {
  const styleId = inferStylePreset(data)
  const style = styleId ? getStyle(styleId) : null
  const styleLabel = style?.label || (String(data.style || '').trim() || 'не выбран')
  const total = Math.round(shots.reduce((sum, shot) => sum + (Number(shot.duration) || 0), 0) * 100) / 100
  const hasTarget = data.targetDuration !== null && data.targetDuration !== undefined && data.targetDuration !== '' && Number.isFinite(Number(data.targetDuration))
  const target = hasTarget ? Number(data.targetDuration) : null
  const targetLine = target !== null ? ` · цель ${fmtSec(target)} с` : ''
  const service = getService(data.service)
  const budget = service ? serviceBudget(service.id, data.targetDuration) : null
  const steps = def.id === 'service' && service ? service.steps : def.what

  const lines = []
  lines.push(`# Задание агенту — ${def.title}`, '')
  lines.push(`- **Проект:** ${data.project || rel}`)
  lines.push(`- **Папка проекта:** ${rel}`)
  lines.push(`- **Тип задания:** ${def.title}`)
  lines.push(`- **Статус:** ${WORK_STATUS}`)
  lines.push(`- **Создано:** ${createdAtHuman} (AI Video Maker)`)
  lines.push(`- **Шот-лист:** шотлист.json`)
  if (planExists) lines.push('- **План сборки:** промпты/план-сборки.md')
  lines.push(`- **Стиль:** ${styleLabel}`)
  if (service) lines.push(`- **Услуга:** ${service.code} · ${service.label} (${service.format}; ${service.durationsText})`)
  if (service) lines.push(`- **Бюджет генераций:** ${budgetText(budget)}`)
  lines.push(`- **Кадров:** ${shots.length} · общая длина ${fmtSec(total)} с${targetLine}`)
  lines.push('')
  lines.push('## Что сделать')
  for (const item of steps) lines.push(`- ${item}`)
  if (service) lines.push('- Сначала локальный слой: титры, графика, монтаж, звук и фото/видео клиента; ИИ — только на утверждённые ИИ-сцены в пределах бюджета.')
  lines.push('- Все кадры шот-листа отмечены статусом «в работе».')
  lines.push('- Платные генерации и подписки не запускать без отдельного ответа владельца о бюджете.')
  lines.push('')
  if (service) {
    lines.push('## Бюджет генераций и экономия', '')
    lines.push(`- **Лимит на проект:** ${budgetText(budget)}.`)
    for (const tip of service.saving) lines.push(`- ${tip}`)
    lines.push('- Генерировать только после согласования раскадровки и ключевых кадров; без дублей «на выбор».')
    lines.push('')
  }
  lines.push('## Кадры', '')

  for (const shot of shots) {
    const block = typeof shot.block === 'string' && shot.block.trim() ? ` · блок: ${shot.block.trim()}` : ''
    const photos = Array.isArray(shot.photos) ? shot.photos : []
    const files = Array.isArray(shot.files) ? shot.files : []
    lines.push(`### #${shot.id} — ${shot.title || 'без названия'} · ${fmtSec(shot.duration)} с${block}`)
    lines.push(`- **Статус кадра:** ${shot.status || WORK_STATUS}`)
    const type = getShotType(shot.shotType)
    if (type) lines.push(`- **Ракурс:** ${shotTypeLine(type)}`)
    lines.push(`- **Описание своими словами:** ${effectiveIdea(shot) || '— не заполнено —'}`)
    lines.push(`- **Промпт мастер-кадра:** ${shot.promptFrame || shot.prompt || '— не собран —'}`)
    if (typeof shot.promptBoard === 'string' && shot.promptBoard.trim()) lines.push(`- **Промпт раскадровки плана:** ${shot.promptBoard}`)
    lines.push(`- **Промпт оживления:** ${shot.promptVideo || '— не собран —'}`)
    if (String(shot.endsOn || '').trim()) lines.push(`- **Финальный кадр (ENDS ON):** ${String(shot.endsOn).trim()}`)
    lines.push(`- **Фото-референсы:** ${photos.length ? photos.join(', ') : 'нет'}`)
    lines.push(`- **Файлы (звук, речь и др.):** ${files.length ? files.join(', ') : 'нет'}`)
    lines.push('')
  }
  return lines.join('\n')
}

export function writeTaskFile(projectAbs, stamp, title, text) {
  const dir = join(projectAbs, TASKS_DIR)
  mkdirSync(dir, { recursive: true })
  for (let n = 1; n < 1000; n += 1) {
    const name = n === 1 ? `${stamp} — ${title}.md` : `${stamp} — ${title} (${n}).md`
    try {
      writeFileSync(join(dir, name), text, { encoding: 'utf8', flag: 'wx' })
      return name
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new ValidationError('слишком много файлов задания за одну секунду — повтори позже')
}

export function createAgentTask(root, rel, body) {
  const type = typeof body?.type === 'string' ? body.type.trim() : ''
  const def = TASK_TYPES[type]
  if (!def) throw new ValidationError('тип задания: «blender3d» (3D в Blender), «master-frames» (мастер-кадры) или «service» (по услуге)')
  const projectAbs = resolveInside(root, rel, 'проект')
  if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const { fileName, data } = readShotlist(projectAbs)
  if (type === 'service' && !getService(data.service)) {
    throw new ValidationError('сначала выбери услугу в проекте — задание «По услуге» строится по её рецепту')
  }
  const shots = Array.isArray(data.shots) ? data.shots : []
  if (!shots.length) throw new ValidationError('в шот-листе нет кадров — задание создавать не на что')

  const now = new Date()
  const createdAt = now.toISOString()
  const stamp = fileStamp(now)
  const updatedShots = shots.map((shot) => ({ ...shot, status: WORK_STATUS }))
  const planExists = existsSync(join(projectAbs, 'промпты', 'план-сборки.md'))
  const taskText = buildTaskText({ def, data, rel, shots: updatedShots, createdAtHuman: humanStamp(now), planExists })
  const filename = writeTaskFile(projectAbs, stamp, def.title, taskText + '\n')
  const file = `${TASKS_DIR}/${filename}`
  const agentTask = {
    id: `${stamp}-${def.slug}`,
    type: def.id,
    title: def.title,
    status: WORK_STATUS,
    file,
    createdAt,
    shots: updatedShots.map((shot) => String(shot.id)),
  }
  const saved = saveShotlist(projectAbs, fileName, { shots: updatedShots, agentTask })

  return {
    ok: true,
    taskText,
    file,
    title: def.title,
    status: WORK_STATUS,
    agentTask,
    backup: saved.backup,
    summary: saved.summary,
  }
}
