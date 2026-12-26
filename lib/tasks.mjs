// Задания, черновики и заявки в папке проекта: список для карточки и чтение по имени.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'

const TASKS_DIR = 'задания'
const MAX_LIST = 40
const MAX_TASK_BYTES = 512 * 1024
const NAME_RE = /^[^\\/:*?"<>|\x00-\x1f]+\.md$/i

function projectDir(root, rel) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  return abs
}

export function taskTitle(name) {
  const stem = String(name || '').replace(/\.md$/i, '')
  const match = stem.match(/^\d{4}-\d{2}-\d{2}-\d{6}\s+—\s+(.+?)(?:\s+\(\d+\))?$/)
  return match ? match[1] : stem
}

export function listProjectTasks(root, rel, limit = 12) {
  const abs = projectDir(root, rel)
  const dir = join(abs, TASKS_DIR)
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return []
  const items = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.md$/i.test(entry.name) || !NAME_RE.test(entry.name)) continue
    try {
      const stat = statSync(join(dir, entry.name))
      items.push({ name: entry.name, title: taskTitle(entry.name), at: stat.mtime.toISOString(), bytes: stat.size })
    } catch {
      // файл могли удалить между чтением папки и проверкой — пропускаем
    }
  }
  items.sort((a, b) => b.name.localeCompare(a.name))
  return items.slice(0, Math.max(1, Math.min(MAX_LIST, Number(limit) || 12)))
}

export function readProjectTask(root, rel, rawName) {
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  if (!name || name.length > 240 || name !== basename(name) || !NAME_RE.test(name) || name.includes('..')) {
    throw new ValidationError('файл задания: недопустимое имя')
  }
  const abs = projectDir(root, rel)
  const filePath = join(abs, TASKS_DIR, name)
  if (!existsSync(filePath) || !statSync(filePath).isFile()) throw new ValidationError('файл задания не найден')
  if (statSync(filePath).size > MAX_TASK_BYTES) throw new ValidationError('файл задания слишком большой')
  return { name, title: taskTitle(name), text: readFileSync(filePath, 'utf8') }
}
