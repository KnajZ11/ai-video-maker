// Библиотека ассетов проекта: изображения, видео, аудио и документы из папки проекта.

import { existsSync, readdirSync, statSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'

const SKIP_DIRS = new Set(['.git', 'node_modules', 'cache', 'задания', 'история-версий', 'повтор-версий', '__pycache__'])
const KINDS = {
  image: new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']),
  video: new Set(['.mp4', '.mov', '.webm', '.mkv']),
  audio: new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus']),
  doc: new Set(['.pdf', '.txt', '.doc', '.docx', '.md']),
}
const MAX_DEPTH = 4
const MAX_FILES = 150
const MAX_READ_DIR = 500

function kindOf(ext) {
  for (const [kind, set] of Object.entries(KINDS)) if (set.has(ext)) return kind
  return null
}

export function listProjectAssets(root, rel, limit = 120) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const items = []
  const walk = (dir, depth) => {
    if (depth > MAX_DEPTH || items.length >= MAX_FILES * 3) return
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries.slice(0, MAX_READ_DIR)) {
      if (entry.name.startsWith('.') || entry.name.endsWith('.bak')) continue
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        walk(full, depth + 1)
        continue
      }
      if (!entry.isFile()) continue
      const ext = extname(entry.name).toLowerCase()
      const kind = kindOf(ext)
      if (!kind) continue
      try {
        const stat = statSync(full)
        if (stat.size > 80 * 1024 * 1024) continue
        const relFile = relative(abs, full).split(sep).join('/')
        const parts = relFile.split('/')
        const folder = parts.length > 1 ? parts[0] : 'корень'
        const shotId = folder === 'референсы' && parts.length > 2 ? parts[1] : null
        items.push({
          rel: relative(root, full).split(sep).join('/'),
          path: relFile,
          name: entry.name,
          folder,
          shotId,
          kind,
          ext,
          bytes: stat.size,
          mtime: stat.mtime.toISOString(),
        })
      } catch { /* файл могли удалить при обходе */ }
    }
  }
  walk(abs, 0)
  items.sort((a, b) => b.mtime.localeCompare(a.mtime))
  const assets = items.slice(0, Math.max(1, Math.min(MAX_FILES, Number(limit) || 120)))
  const counts = { all: assets.length, image: 0, video: 0, audio: 0, doc: 0 }
  for (const asset of assets) counts[asset.kind] += 1
  return { assets, counts }
}
