// Шот-лист проекта: чтение, серверная проверка кадров и сохранение с резервной копией.

import { existsSync, readFileSync, writeFileSync, copyFileSync, renameSync, unlinkSync } from 'node:fs'
import { join, basename } from 'node:path'
import { ValidationError } from './paths.mjs'
import { isStyleId } from './styles.mjs'
import { isShotTypeId } from './shot-types.mjs'
import { pushUndoSnapshot } from './history.mjs'
import { canonicalServiceId } from './services.mjs'

const SHOTLIST_NAMES = ['шотлист.json', 'shotlist.json']
const MAX_SHOTS = 300
const MAX_TITLE = 240
const MAX_PROMPT = 8000
const MAX_DURATION_SEC = 120
const MAX_SHORT = 500
const MAX_FIELD_LONG = 1000
const MAX_REFS = 50
const MAX_PHOTOS = 30
const MIN_TIER_SEC = 20
const MAX_TIER_SEC = 60
const KNOWN_KEYS = new Set(['id', 'title', 'idea', 'prompt', 'promptFrame', 'promptBoard', 'promptVideo', 'endsOn', 'duration', 'status', 'block', 'tool', 'model', 'clip', 'source', 'refs', 'photos', 'files', 'shotType'])

export function findShotlistName(folderAbs) {
  return SHOTLIST_NAMES.find((name) => existsSync(join(folderAbs, name))) || null
}

export function makeShotlistStub(projectTitle) {
  return {
    project: projectTitle || 'Новый заказ',
    size: [1080, 1920],
    fps: 30,
    style: '',
    render: '',
    negatives: '',
    shots: [],
  }
}

function normalizeBase(raw, index, seen) {
  const label = `кадр ${index + 1}`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ValidationError(`${label}: ожидался объект`)
  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) throw new ValidationError(`${label}: неизвестное поле «${key}»`)
  }
  const id = typeof raw.id === 'number' ? String(raw.id) : raw.id
  if (typeof id !== 'string' || !id.trim() || id.trim().length > 20) {
    throw new ValidationError(`${label}: id — непустая строка до 20 символов`)
  }
  const cleanId = id.trim()
  if (seen.has(cleanId)) throw new ValidationError(`${label}: id «${cleanId}» повторяется`)
  seen.add(cleanId)

  const title = typeof raw.title === 'string' ? raw.title.trim() : ''
  if (!title || title.length > MAX_TITLE) {
    throw new ValidationError(`${label}: title — непустая строка до ${MAX_TITLE} символов`)
  }
  for (const key of ['prompt', 'promptFrame', 'promptBoard', 'promptVideo', 'idea']) {
    if (typeof raw[key] === 'string' && raw[key].length > MAX_PROMPT) {
      throw new ValidationError(`${label}: ${key} длиннее ${MAX_PROMPT} символов`)
    }
  }
  if (raw.status !== undefined && (typeof raw.status !== 'string' || raw.status.length > 40)) {
    throw new ValidationError(`${label}: status — строка до 40 символов`)
  }
  const duration = Number(raw.duration)
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION_SEC) {
    throw new ValidationError(`${label}: duration — число от 0,1 до ${MAX_DURATION_SEC} с`)
  }
  return { label, shot: { id: cleanId, title, duration: Math.round(duration * 100) / 100 } }
}

function attachOptional(raw, label, shot) {
  if (raw.idea !== undefined) shot.idea = raw.idea
  if (raw.prompt !== undefined) shot.prompt = raw.prompt
  if (raw.promptFrame !== undefined) shot.promptFrame = raw.promptFrame
  if (typeof raw.promptBoard === 'string') shot.promptBoard = raw.promptBoard
  if (raw.promptVideo !== undefined) shot.promptVideo = raw.promptVideo
  if (raw.status !== undefined) shot.status = raw.status
  for (const key of ['block', 'tool', 'model', 'clip', 'source']) {
    if (raw[key] === undefined) continue
    const nullable = key === 'clip' || key === 'source'
    const limit = nullable ? MAX_FIELD_LONG : MAX_SHORT
    if (raw[key] === null && nullable) { shot[key] = null; continue }
    if (typeof raw[key] !== 'string' || raw[key].length > limit) {
      throw new ValidationError(`${label}: поле «${key}» — строка до ${limit} символов`)
    }
    shot[key] = raw[key]
  }
  if (raw.shotType !== undefined && raw.shotType !== null && raw.shotType !== '') {
    if (typeof raw.shotType !== 'string' || !isShotTypeId(raw.shotType)) {
      throw new ValidationError(`${label}: неизвестный ракурс «${String(raw.shotType).slice(0, 60)}»`)
    }
    shot.shotType = raw.shotType
  }
  if (raw.endsOn !== undefined && raw.endsOn !== null) {
    if (typeof raw.endsOn !== 'string' || raw.endsOn.length > MAX_FIELD_LONG) {
      throw new ValidationError(`${label}: endsOn (финальный кадр) — строка до ${MAX_FIELD_LONG} символов`)
    }
    if (raw.endsOn.trim()) shot.endsOn = raw.endsOn
  }
  if (raw.refs !== undefined) {
    if (!Array.isArray(raw.refs) || raw.refs.length > MAX_REFS
      || raw.refs.some((ref) => typeof ref !== 'string' || ref.length > MAX_SHORT)) {
      throw new ValidationError(`${label}: refs — массив строк до ${MAX_REFS} штук`)
    }
    shot.refs = [...raw.refs]
  }
  for (const [key, fieldLabel] of [['photos', 'фото'], ['files', 'файла']]) {
    if (raw[key] === undefined) continue
    if (!Array.isArray(raw[key]) || raw[key].length > MAX_PHOTOS) {
      throw new ValidationError(`${label}: ${key} — массив до ${MAX_PHOTOS} путей`)
    }
    shot[key] = raw[key].map((item) => {
      if (typeof item !== 'string') throw new ValidationError(`${label}: путь ${fieldLabel} должен быть строкой`)
      const clean = item.trim().replace(/\\/g, '/')
      const parts = clean.split('/')
      if (!clean || clean.length > 300 || clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.includes(':')
        || parts.some((part) => part === '' || part === '.' || part === '..')) {
        throw new ValidationError(`${label}: недопустимый путь ${fieldLabel} «${item}»`)
      }
      return parts.join('/')
    })
  }
}

export function validateShots(input) {
  if (!Array.isArray(input)) throw new ValidationError('shots: нужен массив кадров')
  if (input.length > MAX_SHOTS) throw new ValidationError(`кадров больше ${MAX_SHOTS} — это не шот-лист`)
  const seen = new Set()
  return input.map((raw, index) => {
    const { label, shot } = normalizeBase(raw, index, seen)
    attachOptional(raw, label, shot)
    return shot
  })
}

export function summarize(data) {
  const shots = Array.isArray(data?.shots) ? data.shots : []
  const total = shots.reduce((sum, shot) => sum + (Number(shot.duration) || 0), 0)
  const byStatus = {}
  for (const shot of shots) {
    const key = shot.status || 'без статуса'
    byStatus[key] = (byStatus[key] || 0) + 1
  }
  const totalDuration = Math.round(total * 100) / 100
  return {
    count: shots.length,
    totalDuration,
    inTier: totalDuration >= MIN_TIER_SEC && totalDuration <= MAX_TIER_SEC,
    byStatus,
  }
}

export function readShotlist(folderAbs) {
  const fileName = findShotlistName(folderAbs)
  if (!fileName) throw new ValidationError('в папке нет шотлиста (шотлист.json или shotlist.json)')
  const filePath = join(folderAbs, fileName)
  let data
  try {
    data = JSON.parse(readFileSync(filePath, 'utf8'))
  } catch (error) {
    throw new ValidationError(`шот-лист не читается как JSON: ${error.message}`)
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.shots)) {
    throw new ValidationError('в шот-листе нет массива shots')
  }
  return { fileName, data, summary: summarize(data) }
}

export function normalizeTargetDuration(value) {
  if (value === null || value === undefined || value === '') return null
  const target = Number(value)
  if (!Number.isFinite(target) || target < 0.5 || target > 600) {
    throw new ValidationError('цель по времени: число от 0,5 до 600 с')
  }
  return Math.round(target * 10) / 10
}

function validateAgentTask(raw) {
  if (raw === null) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ValidationError('agentTask: объект или null')
  const allowed = new Set(['id', 'type', 'title', 'status', 'file', 'createdAt', 'shots'])
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) throw new ValidationError(`agentTask: неизвестное поле «${key}»`)
  }
  if (raw.type !== 'blender3d' && raw.type !== 'master-frames' && raw.type !== 'service') {
    throw new ValidationError('agentTask: неизвестный тип задания')
  }
  const out = { type: raw.type }
  for (const [key, max] of [['id', 80], ['title', 160], ['status', 40], ['file', 400], ['createdAt', 40]]) {
    const value = raw[key]
    if (typeof value !== 'string' || !value.trim() || value.length > max) {
      throw new ValidationError(`agentTask.${key}: строка до ${max} символов`)
    }
    out[key] = value
  }
  if (!Array.isArray(raw.shots) || raw.shots.length > MAX_SHOTS
    || raw.shots.some((item) => typeof item !== 'string' || !item || item.length > 20)) {
    throw new ValidationError(`agentTask.shots: массив id кадров до ${MAX_SHOTS} штук`)
  }
  out.shots = [...raw.shots]
  return out
}

export function saveShotlist(folderAbs, fileName, payload) {
  if (!SHOTLIST_NAMES.includes(fileName)) throw new ValidationError('недопустимое имя файла шот-листа')
  const filePath = join(folderAbs, fileName)
  if (!existsSync(filePath)) throw new ValidationError('файл шот-листа не найден')
  const rawShots = Array.isArray(payload) ? payload : payload?.shots
  const shots = validateShots(rawShots)
  const hasTarget = !Array.isArray(payload) && payload !== null && typeof payload === 'object' && 'targetDuration' in payload
  const target = hasTarget ? normalizeTargetDuration(payload.targetDuration) : undefined
  const hasProject = !Array.isArray(payload) && payload !== null && typeof payload === 'object' && 'project' in payload
  let project
  if (hasProject) {
    if (typeof payload.project !== 'string' || !payload.project.trim()) throw new ValidationError('название проекта не может быть пустым')
    project = payload.project.trim()
    if (project.length > 160) throw new ValidationError('название проекта — до 160 символов')
  }
  const hasKind = !Array.isArray(payload) && payload !== null && typeof payload === 'object' && 'kind' in payload
  let kind
  if (hasKind) {
    if (payload.kind !== 'project' && payload.kind !== 'order') throw new ValidationError('тип проекта: «проект» или «заказ»')
    kind = payload.kind
  }
  const hasStyle = !Array.isArray(payload) && payload !== null && typeof payload === 'object' && 'stylePreset' in payload
  let stylePreset
  if (hasStyle) {
    const raw = payload.stylePreset
    if (raw === null || raw === undefined || raw === '') stylePreset = null
    else if (!isStyleId(raw)) throw new ValidationError('неизвестный стиль ролика')
    else stylePreset = raw
  }
  const hasAgentTask = !Array.isArray(payload) && payload !== null && typeof payload === 'object' && 'agentTask' in payload
  const agentTask = hasAgentTask ? validateAgentTask(payload.agentTask) : undefined
  const hasService = !Array.isArray(payload) && payload !== null && typeof payload === 'object' && 'service' in payload
  let service
  if (hasService) {
    const raw = payload.service
    if (raw === null || raw === undefined || raw === '') service = null
    else {
      service = canonicalServiceId(raw)
      if (!service) throw new ValidationError('услуга: неизвестный код (доступны: ad, v1–v6)')
    }
  }

  let previous
  try {
    previous = JSON.parse(readFileSync(filePath, 'utf8'))
  } catch (error) {
    throw new ValidationError(`текущий шот-лист повреждён, не перезаписываю: ${error.message}`)
  }
  if (!previous || typeof previous !== 'object' || Array.isArray(previous)) {
    throw new ValidationError('текущий шот-лист повреждён, не перезаписываю')
  }

  const next = { ...previous, shots }
  if (hasProject) next.project = project
  if (hasKind) next.kind = kind
  if (hasTarget) {
    if (target === null) delete next.targetDuration
    else next.targetDuration = target
  }
  if (hasStyle) {
    if (stylePreset === null) delete next.stylePreset
    else next.stylePreset = stylePreset
  }
  if (hasAgentTask) {
    if (agentTask === null) delete next.agentTask
    else next.agentTask = agentTask
  }
  if (hasService) {
    if (service === null) delete next.service
    else next.service = service
  }
  const backupPath = filePath + '.bak'
  const tempPath = filePath + '.tmp'
  try {
    pushUndoSnapshot(folderAbs, fileName)
    copyFileSync(filePath, backupPath)
    writeFileSync(tempPath, JSON.stringify(next, null, 2) + '\n', 'utf8')
    renameSync(tempPath, filePath)
  } catch (error) {
    if (existsSync(tempPath)) {
      try { unlinkSync(tempPath) } catch { /* временный файл мог не создаться */ }
    }
    throw error
  }
  const targetOut = hasTarget ? target : normalizeTargetDuration(previous.targetDuration)
  const styleOut = hasStyle ? stylePreset : (isStyleId(previous.stylePreset) ? previous.stylePreset : null)
  const projectOut = hasProject ? project : (typeof previous.project === 'string' ? previous.project : '')
  const kindOut = hasKind ? kind : (previous.kind === 'order' || previous.kind === 'project' ? previous.kind : null)
  const agentTaskOut = hasAgentTask ? agentTask : (previous.agentTask && typeof previous.agentTask === 'object' ? previous.agentTask : null)
  const serviceOut = hasService ? service : canonicalServiceId(previous.service)
  return { fileName, backup: basename(backupPath), summary: summarize(next), targetDuration: targetOut, stylePreset: styleOut, project: projectOut, kind: kindOut, agentTask: agentTaskOut, service: serviceOut }
}
