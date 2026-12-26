// Журнал фактических генераций проекта: сколько запросов, какие кадры, модели, токены.

import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'

const FILE = 'журнал-генераций.json'
const MAX_ENTRIES = 200
const KINDS = new Set(['image', 'video', 'audio', 'other'])
const LIMITS = { model: 80, note: 400, shotId: 20, tokens: 100_000_000 }

function projectDir(root, rel) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs)) throw new ValidationError('папка проекта не найдена')
  return abs
}

function emptyJournal() {
  return { version: 1, entries: [] }
}

export function summarizeGenerations(entries) {
  const summary = { images: 0, videos: 0, audio: 0, other: 0, total: 0, tokens: 0 }
  for (const entry of entries) {
    if (entry.kind === 'image') summary.images += 1
    else if (entry.kind === 'video') summary.videos += 1
    else if (entry.kind === 'audio') summary.audio += 1
    else summary.other += 1
    if (Number.isFinite(entry.tokens)) summary.tokens += entry.tokens
    summary.total += 1
  }
  return summary
}

export function readGenerations(projectAbs) {
  const filePath = join(projectAbs, FILE)
  if (!existsSync(filePath)) return { ...emptyJournal(), summary: summarizeGenerations([]) }
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    const entries = Array.isArray(parsed?.entries) ? parsed.entries.filter((item) => item && typeof item === 'object') : []
    return { version: 1, entries, summary: summarizeGenerations(entries) }
  } catch {
    return { ...emptyJournal(), summary: summarizeGenerations([]) }
  }
}

function writeJournal(projectAbs, entries) {
  const filePath = join(projectAbs, FILE)
  const tempPath = filePath + '.tmp'
  try {
    writeFileSync(tempPath, JSON.stringify({ version: 1, entries }, null, 2) + '\n', 'utf8')
    renameSync(tempPath, filePath)
  } catch (error) {
    if (existsSync(tempPath)) {
      try { unlinkSync(tempPath) } catch { /* временный файл мог не создаться */ }
    }
    throw error
  }
}

export function addGeneration(root, rel, input = {}) {
  const abs = projectDir(root, rel)
  const kind = typeof input.kind === 'string' ? input.kind.trim().toLowerCase() : ''
  if (!KINDS.has(kind)) throw new ValidationError('тип генерации: image, video, audio или other')
  const model = typeof input.model === 'string' ? input.model.trim() : ''
  if (model.length > LIMITS.model) throw new ValidationError(`модель — до ${LIMITS.model} символов`)
  const note = typeof input.note === 'string' ? input.note.trim() : ''
  if (note.length > LIMITS.note) throw new ValidationError(`заметка — до ${LIMITS.note} символов`)
  const shotId = input.shotId === null || input.shotId === undefined || input.shotId === '' ? null : String(input.shotId).trim()
  if (shotId !== null && (!shotId || shotId.length > LIMITS.shotId)) throw new ValidationError('кадр: id до 20 символов')
  let tokens = null
  if (input.tokens !== null && input.tokens !== undefined && input.tokens !== '') {
    const value = Number(input.tokens)
    if (!Number.isFinite(value) || value < 0 || value > LIMITS.tokens) throw new ValidationError(`токены: число от 0 до ${LIMITS.tokens}`)
    tokens = Math.round(value)
  }
  const entry = {
    id: randomUUID().slice(0, 12), at: new Date().toISOString(), shotId, kind, model, tokens, note,
  }
  const current = readGenerations(abs).entries
  const entries = [entry, ...current].slice(0, MAX_ENTRIES)
  writeJournal(abs, entries)
  return { ok: true, entry, entries, summary: summarizeGenerations(entries) }
}

export function removeGeneration(root, rel, id) {
  const abs = projectDir(root, rel)
  const key = typeof id === 'string' ? id.trim() : ''
  if (!key) throw new ValidationError('не указан id генерации')
  const current = readGenerations(abs).entries
  const entries = current.filter((item) => item.id !== key)
  if (entries.length === current.length) throw new ValidationError('запись генерации не найдена')
  writeJournal(abs, entries)
  return { ok: true, id: key, entries, summary: summarizeGenerations(entries) }
}
