// Откат и повтор правок шот-листа по снимкам истории AI Video Maker.

import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { ValidationError } from './paths.mjs'
import { openProjectFolder, assertRevision } from './agent-edit.mjs'
import { readShotlist, validateShots } from './shotlist.mjs'
import { fileRevision } from './revision.mjs'
import { appendActivity, diffSnapshots, summarizeDiff } from './activity.mjs'
import { addSnapshot, backupCurrentFile, listSnapshots, UNDO_DIR, REDO_DIR } from './history.mjs'

function readSnapshot(filePath) {
  const buffer = readFileSync(filePath)
  let data
  try {
    data = JSON.parse(buffer.toString('utf8'))
  } catch (error) {
    throw new ValidationError(`снимок истории повреждён: ${error.message}`)
  }
  if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.shots)) {
    throw new ValidationError('снимок истории повреждён: нет массива shots')
  }
  validateShots(data.shots)
  return buffer
}

function writeAtomic(filePath, buffer) {
  const tempPath = filePath + '.tmp'
  try {
    writeFileSync(tempPath, buffer)
    renameSync(tempPath, filePath)
  } catch (error) {
    if (existsSync(tempPath)) {
      try { unlinkSync(tempPath) } catch { /* временный файл мог не создаться */ }
    }
    throw error
  }
}

function moveHistory(root, rel, body, actorValue, direction) {
  const isUndo = direction === 'undo'
  const { abs, fileName } = openProjectFolder(root, rel)
  assertRevision(abs, fileName, body?.expectedRevision)

  const fromDir = isUndo ? UNDO_DIR : REDO_DIR
  const toDir = isUndo ? REDO_DIR : UNDO_DIR
  const snapshots = listSnapshots(abs, fromDir)
  if (!snapshots.length) {
    throw new ValidationError(isUndo ? 'откатывать нечего: история пуста' : 'повторять нечего: отменённых правок нет')
  }
  const latest = snapshots[0]
  const snapshotBuffer = readSnapshot(latest.filePath)

  const beforeData = readShotlist(abs).data
  const filePath = join(abs, fileName)
  const currentBuffer = readFileSync(filePath)

  addSnapshot(abs, toDir, currentBuffer)
  backupCurrentFile(abs, fileName)
  writeAtomic(filePath, snapshotBuffer)
  unlinkSync(latest.filePath)

  const after = readShotlist(abs)
  const next = fileRevision(abs, fileName)
  const diff = diffSnapshots(beforeData, after.data)
  const text = summarizeDiff(diff)
  const label = isUndo ? 'откат' : 'повтор'
  appendActivity(abs, { actor: actorValue, action: direction, summary: `${label}: ${text}`, revision: next.revision })

  return {
    ok: true,
    fileName,
    revision: next.revision,
    updatedAt: next.updatedAt,
    backup: basename(filePath) + '.bak',
    summary: after.summary,
    changes: diff,
    text,
    action: direction,
  }
}

export function undoProject(root, rel, body = {}, actorValue = 'agent') {
  return moveHistory(root, rel, body, actorValue, 'undo')
}

export function redoProject(root, rel, body = {}, actorValue = 'agent') {
  return moveHistory(root, rel, body, actorValue, 'redo')
}
