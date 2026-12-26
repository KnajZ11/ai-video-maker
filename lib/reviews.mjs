// Ревью-заметки по кадрам: файл ревью.json в папке проекта, добавление и закрытие заметок.

import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist } from './shotlist.mjs'
import { canonicalActor } from './activity.mjs'

const FILE = 'ревью.json'
const MAX_NOTES = 300
const MAX_TEXT = 1000

function projectDir(root, rel) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs)) throw new ValidationError('папка проекта не найдена')
  return abs
}

export function readReviews(projectAbs) {
  const filePath = join(projectAbs, FILE)
  if (!existsSync(filePath)) return []
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    return Array.isArray(parsed?.notes) ? parsed.notes.filter((note) => note && typeof note === 'object') : []
  } catch {
    return []
  }
}

function writeReviews(projectAbs, notes) {
  const filePath = join(projectAbs, FILE)
  const tempPath = filePath + '.tmp'
  try {
    writeFileSync(tempPath, JSON.stringify({ version: 1, notes: notes.slice(0, MAX_NOTES) }, null, 2) + '\n', 'utf8')
    renameSync(tempPath, filePath)
  } catch (error) {
    if (existsSync(tempPath)) {
      try { unlinkSync(tempPath) } catch { /* временный файл мог не создаться */ }
    }
    throw error
  }
}

function assertShot(projectAbs, shotId) {
  const id = typeof shotId === 'string' || typeof shotId === 'number' ? String(shotId).trim() : ''
  if (!id || id.length > 20) throw new ValidationError('ревью: не указан кадр')
  const { data } = readShotlist(projectAbs)
  if (!Array.isArray(data.shots) || !data.shots.some((shot) => String(shot.id) === id)) {
    throw new ValidationError(`ревью: кадр #${id} не найден`)
  }
  return id
}

export function addReview(root, rel, input = {}, actorValue = 'owner') {
  const abs = projectDir(root, rel)
  const shotId = assertShot(abs, input.shotId)
  const text = typeof input.text === 'string' ? input.text.trim() : ''
  if (!text) throw new ValidationError('ревью: пустая заметка')
  if (text.length > MAX_TEXT) throw new ValidationError(`ревью: заметка длиннее ${MAX_TEXT} символов`)
  const note = {
    id: randomUUID().slice(0, 12), shotId, text, actor: canonicalActor(actorValue, 'owner'),
    resolved: false, at: new Date().toISOString(),
  }
  const notes = [note, ...readReviews(abs)].slice(0, MAX_NOTES)
  writeReviews(abs, notes)
  return { ok: true, note, notes }
}

export function updateReview(root, rel, input = {}) {
  const abs = projectDir(root, rel)
  const id = typeof input.id === 'string' ? input.id.trim() : ''
  if (!id) throw new ValidationError('ревью: не указан id заметки')
  if (typeof input.resolved !== 'boolean') throw new ValidationError('ревью: resolved — true или false')
  const notes = readReviews(abs)
  const index = notes.findIndex((note) => note.id === id)
  if (index < 0) throw new ValidationError('ревью: заметка не найдена')
  notes[index] = { ...notes[index], resolved: input.resolved, resolvedAt: input.resolved ? new Date().toISOString() : null }
  writeReviews(abs, notes)
  return { ok: true, note: notes[index], notes }
}

export function removeReview(root, rel, id) {
  const abs = projectDir(root, rel)
  const key = typeof id === 'string' ? id.trim() : ''
  if (!key) throw new ValidationError('ревью: не указан id заметки')
  const notes = readReviews(abs)
  const next = notes.filter((note) => note.id !== key)
  if (next.length === notes.length) throw new ValidationError('ревью: заметка не найдена')
  writeReviews(abs, next)
  return { ok: true, id: key, notes: next }
}
