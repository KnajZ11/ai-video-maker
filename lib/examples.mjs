// Примеры готовых видео: снимок шот-листа и ссылка на экспорт для повторного использования.

import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist, saveShotlist } from './shotlist.mjs'
import { createOrder } from './orders.mjs'
import { getService } from './services.mjs'
import { getStyle, inferStylePreset } from './styles.mjs'
import { readGenerations } from './generations.mjs'

const EXAMPLES_REL = 'материалы/примеры-видео'
const FILE = 'examples.json'
const MAX_EXAMPLES = 50
const MAX_NOTE = 500
const MAX_TITLE = 160
const VIDEO_EXT = /\.(mp4|mov|webm|mkv)$/i

function examplesDir(root) {
  const dir = resolveInside(root, EXAMPLES_REL, 'примеры')
  mkdirSync(dir, { recursive: true })
  return dir
}

function readAll(root) {
  const filePath = join(examplesDir(root), FILE)
  if (!existsSync(filePath)) return []
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8'))
    return Array.isArray(parsed?.examples) ? parsed.examples.filter((item) => item && typeof item === 'object') : []
  } catch {
    return []
  }
}

function writeAll(root, examples) {
  const filePath = join(examplesDir(root), FILE)
  const tempPath = filePath + '.tmp'
  try {
    writeFileSync(tempPath, JSON.stringify({ version: 1, examples }, null, 2) + '\n', 'utf8')
    renameSync(tempPath, filePath)
  } catch (error) {
    if (existsSync(tempPath)) {
      try { unlinkSync(tempPath) } catch { /* временный файл мог не создаться */ }
    }
    throw error
  }
}

function summaryOf(example) {
  const shots = Array.isArray(example.shots) ? example.shots : []
  return {
    id: example.id, title: example.title, note: example.note || '', service: example.service || null,
    serviceLabel: example.serviceLabel || (example.service ? getService(example.service)?.label || '' : ''),
    stylePreset: example.stylePreset || null, styleLabel: example.styleLabel || '',
    targetDuration: example.targetDuration ?? null, shotsCount: shots.length,
    totalDuration: Math.round(shots.reduce((sum, shot) => sum + (Number(shot.duration) || 0), 0) * 100) / 100,
    createdAt: example.createdAt, sourceRel: example.sourceRel, videoRel: example.videoRel, generations: example.generations || null,
  }
}

export function listExamples(root) {
  return readAll(root).map(summaryOf)
}

function newestExportVideo(projectAbs) {
  const dir = join(projectAbs, 'экспорт')
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return null
  const candidates = []
  const walk = (current, depth) => {
    if (depth > 2) return
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const full = join(current, entry.name)
      if (entry.isDirectory()) { walk(full, depth + 1); continue }
      if (!entry.isFile() || !VIDEO_EXT.test(entry.name)) continue
      try {
        const stat = statSync(full)
        candidates.push({ full, mtime: stat.mtimeMs, size: stat.size })
      } catch { /* файл могли удалить */ }
    }
  }
  walk(dir, 0)
  candidates.sort((a, b) => b.mtime - a.mtime)
  return candidates[0] || null
}

function snapshotShot(shot, index) {
  const out = { id: String(shot.id ?? index + 1), title: shot.title || 'кадр', duration: Number(shot.duration) || 2 }
  const idea = shot.idea ?? shot.prompt
  if (typeof idea === 'string' && idea.trim()) out.idea = idea
  for (const key of ['block', 'shotType', 'promptFrame', 'promptBoard', 'promptVideo', 'endsOn']) {
    if (typeof shot[key] === 'string' && shot[key].trim()) out[key] = shot[key]
  }
  return out
}

export function createExample(root, rel, input = {}) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const { data } = readShotlist(abs)
  const shots = Array.isArray(data.shots) ? data.shots : []
  if (!shots.length) throw new ValidationError('в проекте нет кадров — пример сохранять не из чего')
  const video = newestExportVideo(abs)
  if (!video) throw new ValidationError('в папке экспорт нет готового видео — сначала выгрузи ролик')
  const title = (typeof input.title === 'string' && input.title.trim() ? input.title.trim() : (data.project || rel)).slice(0, MAX_TITLE)
  const note = typeof input.note === 'string' ? input.note.trim() : ''
  if (note.length > MAX_NOTE) throw new ValidationError(`заметка к примеру — до ${MAX_NOTE} символов`)
  const service = getService(data.service)
  const styleId = inferStylePreset(data)
  const style = styleId ? getStyle(styleId) : null
  const example = {
    id: randomUUID().slice(0, 10),
    createdAt: new Date().toISOString(),
    title,
    note,
    sourceRel: rel,
    videoRel: relative(root, video.full).split(sep).join('/'),
    service: service?.id || null,
    serviceLabel: service?.label || '',
    stylePreset: styleId || null,
    styleLabel: style?.label || '',
    targetDuration: Number.isFinite(data.targetDuration) ? data.targetDuration : null,
    shots: shots.map(snapshotShot),
    generations: readGenerations(abs).summary,
  }
  const all = readAll(root)
  writeAll(root, [example, ...all].slice(0, MAX_EXAMPLES))
  return { ok: true, example: summaryOf(example) }
}

export function useExample(root, input = {}) {
  const id = typeof input.id === 'string' ? input.id.trim() : ''
  if (!id) throw new ValidationError('не указан пример')
  const example = readAll(root).find((item) => item.id === id)
  if (!example) throw new ValidationError('пример не найден')
  const orderId = typeof input.orderId === 'string' ? input.orderId.trim() : ''
  if (!orderId) throw new ValidationError('не указан ID нового заказа')
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  const created = createOrder(root, { id: orderId, title: title || example.title, service: example.service || null })
  const orderAbs = join(root, 'Заказы', orderId)
  const { fileName } = readShotlist(orderAbs)
  const shots = (Array.isArray(example.shots) ? example.shots : []).map((shot, index) => {
    const out = snapshotShot(shot, index)
    delete out.status
    return { ...out, status: 'идея' }
  })
  const saved = saveShotlist(orderAbs, fileName, {
    shots,
    targetDuration: example.targetDuration ?? null,
    stylePreset: example.stylePreset || null,
  })
  try {
    appendFileSync(join(orderAbs, 'README.md'), `- Пример: ${example.title} (${example.id})\n`, 'utf8')
  } catch { /* README не обязателен для работы заказа */ }
  return {
    ok: true, rel: created.rel, id: created.id, service: created.service || null,
    exampleId: example.id, shots: saved.summary.count, summary: saved.summary, targetDuration: saved.targetDuration,
  }
}
