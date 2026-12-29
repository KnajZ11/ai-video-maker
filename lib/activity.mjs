// Журнал правок проекта: кто (владелец/агент/AI Video Maker) и что изменил. Хранится рядом с шот-листом.

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const FILE = 'журнал-правок.json'
const MAX_EVENTS = 100
const FIELD_LABEL = {
  title: 'название', duration: 'длительность', idea: 'описание', status: 'статус', block: 'блок',
  shotType: 'ракурс', promptFrame: 'промпт кадра', promptBoard: 'раскадровка плана', promptVideo: 'промпт видео', prompt: 'промпт', endsOn: 'финальный кадр',
  photos: 'фото', files: 'файлы',
}
const SETTING_LABEL = {
  project: 'название проекта', kind: 'тип', stylePreset: 'стиль', targetDuration: 'цель по времени',
  service: 'услуга',
}

export function normalizeActor(value, fallback = 'owner') {
  return canonicalActor(value, fallback)
}

export function canonicalActor(value, fallback = 'owner') {
  return value === 'owner' || value === 'agent' || value === 'pult' ? value : fallback
}

export function readActivity(projectAbs) {
  const filePath = join(projectAbs, FILE)
  if (!existsSync(filePath)) return []
  try {
    const data = JSON.parse(readFileSync(filePath, 'utf8'))
    return Array.isArray(data?.events) ? data.events : []
  } catch {
    return []
  }
}

export function appendActivity(projectAbs, entry) {
  const events = readActivity(projectAbs)
  const event = {
    at: new Date().toISOString(),
    actor: normalizeActor(entry?.actor, 'owner'),
    action: String(entry?.action || 'save').slice(0, 40),
    summary: String(entry?.summary || '').slice(0, 700),
    revision: entry?.revision || null,
  }
  const next = { version: 1, events: [event, ...events].slice(0, MAX_EVENTS) }
  try {
    const filePath = join(projectAbs, FILE)
    const tmp = filePath + '.tmp'
    writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', 'utf8')
    renameSync(tmp, filePath)
  } catch (error) {
    // журнал не должен ломать сохранение шот-листа, но сбой должен быть виден в логе сервера
    console.warn('[AI Video Maker] журнал правок не записан:', error.message)
  }
  return event
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function diffSnapshots(before, after) {
  const beforeShots = Array.isArray(before?.shots) ? before.shots : []
  const afterShots = Array.isArray(after?.shots) ? after.shots : []
  const beforeById = new Map(beforeShots.map((shot) => [String(shot.id), shot]))
  const afterIds = new Set(afterShots.map((shot) => String(shot.id)))
  const added = afterShots.map((shot) => String(shot.id)).filter((id) => !beforeById.has(id))
  const removed = beforeShots.map((shot) => String(shot.id)).filter((id) => !afterIds.has(id))
  const changed = []
  for (const shot of afterShots) {
    const old = beforeById.get(String(shot.id))
    if (!old) continue
    const keys = new Set([...Object.keys(old), ...Object.keys(shot)])
    const fields = []
    for (const key of keys) {
      if (key === 'id') continue
      if (!same(old[key], shot[key])) {
        const label = FIELD_LABEL[key] || key
        if (!fields.includes(label)) fields.push(label)
      }
    }
    if (fields.length) changed.push({ id: String(shot.id), fields })
  }
  const settings = []
  for (const key of Object.keys(SETTING_LABEL)) {
    const a = key === 'stylePreset' ? before?.stylePreset ?? null : before?.[key]
    const b = key === 'stylePreset' ? after?.stylePreset ?? null : after?.[key]
    // stylePreset может быть вычислен из style; не считаем шумом, если поле не задано в обоих
    if (!same(a, b)) settings.push(SETTING_LABEL[key])
  }
  return { added, removed, changed, settings }
}

export function summarizeDiff(diff) {
  const parts = []
  if (diff.added.length) parts.push(`добавлены кадры: ${diff.added.map((id) => '#' + id).join(', ')}`)
  if (diff.removed.length) parts.push(`удалены: ${diff.removed.map((id) => '#' + id).join(', ')}`)
  if (diff.changed.length) {
    parts.push(`изменены: ${diff.changed.map((item) => `#${item.id} (${item.fields.join(', ')})`).join(', ')}`)
  }
  if (diff.settings.length) parts.push(`настройки: ${diff.settings.join(', ')}`)
  return parts.length ? parts.join('; ').slice(0, 700) : 'без изменений'
}
