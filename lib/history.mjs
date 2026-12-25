// История версий шот-листа: снимки для отката (undo) и повтора (redo) рядом с проектом.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export const UNDO_DIR = 'история-версий'
export const REDO_DIR = 'повтор-версий'
export const MAX_SNAPSHOTS = 30
const SNAPSHOT_NAME = /^(\d{13})-[0-9a-f]{16}(?:-\d+)?\.json$/

function revisionOf(buffer) {
  return createHash('sha256').update(buffer).digest('hex').slice(0, 16)
}

function snapshotName(dirAbs, revision) {
  const stamp = String(Date.now()).padStart(13, '0')
  let name = `${stamp}-${revision}.json`
  let suffix = 1
  while (existsSync(join(dirAbs, name))) {
    name = `${stamp}-${revision}-${suffix}.json`
    suffix += 1
  }
  return name
}

export function listSnapshots(projectAbs, dirName) {
  const dirAbs = join(projectAbs, dirName)
  if (!existsSync(dirAbs)) return []
  const items = []
  for (const name of readdirSync(dirAbs)) {
    if (!SNAPSHOT_NAME.test(name)) continue
    const filePath = join(dirAbs, name)
    try {
      const stat = statSync(filePath)
      if (!stat.isFile()) continue
      items.push({ name, filePath, savedAt: stat.mtime.toISOString() })
    } catch {
      // файл могли удалить между чтением папки и проверкой — пропускаем
    }
  }
  return items.sort((a, b) => b.name.localeCompare(a.name))
}

export function addSnapshot(projectAbs, dirName, buffer, limit = MAX_SNAPSHOTS) {
  const dirAbs = join(projectAbs, dirName)
  mkdirSync(dirAbs, { recursive: true })
  const revision = revisionOf(buffer)
  const name = snapshotName(dirAbs, revision)
  writeFileSync(join(dirAbs, name), buffer)
  for (const old of listSnapshots(projectAbs, dirName).slice(limit)) {
    try { unlinkSync(old.filePath) } catch (error) { console.warn('[AI Video Maker] старый снимок истории не удалён:', error.message) }
  }
  return { name, revision, savedAt: new Date().toISOString() }
}

// Вызывается перед сохранением шот-листа: текущая версия становится откатом,
// а прежняя ветка повтора закрывается (новая правка отменяет redo).
export function pushUndoSnapshot(projectAbs, fileName, options = {}) {
  const buffer = readFileSync(join(projectAbs, fileName))
  const snapshot = addSnapshot(projectAbs, UNDO_DIR, buffer, options.limit || MAX_SNAPSHOTS)
  if (options.clearRedo !== false) rmSync(join(projectAbs, REDO_DIR), { recursive: true, force: true })
  return snapshot
}

// Копия текущего файла в .bak перед перезаписью (страховка на случай сбоя записи).
export function backupCurrentFile(projectAbs, fileName) {
  const filePath = join(projectAbs, fileName)
  copyFileSync(filePath, filePath + '.bak')
}
