// Точечные правки проекта агентом (PATCH): меняем только указанные кадры/поля, с проверкой ревизии.

import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { ConflictError, ValidationError, resolveInside } from './paths.mjs'
import { findShotlistName, readShotlist, saveShotlist } from './shotlist.mjs'
import { fileRevision } from './revision.mjs'
import { appendActivity, diffSnapshots, normalizeActor, summarizeDiff } from './activity.mjs'

const SHOT_FIELDS = new Set([
  'title', 'duration', 'idea', 'status', 'block', 'shotType', 'endsOn', 'promptFrame', 'promptBoard', 'promptVideo', 'photos', 'files',
])
const SETTINGS = new Set(['project', 'kind', 'stylePreset', 'targetDuration', 'service'])

export function openProjectFolder(root, rel) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const fileName = findShotlistName(abs)
  if (!fileName) throw new ValidationError('в папке проекта нет шот-листа')
  return { abs, fileName }
}

export function assertRevision(abs, fileName, expectedRevision) {
  const head = fileRevision(abs, fileName)
  if (expectedRevision && expectedRevision !== head.revision) {
    throw new ConflictError('Файл уже изменился (возможно, его правил агент или другое окно). Обнови версию или подтверди перезапись.', {
      code: 'conflict', revision: head.revision, updatedAt: head.updatedAt,
    })
  }
  return head
}

export function applyProjectPatch(root, rel, body, actorValue = 'agent') {
  const { abs, fileName } = openProjectFolder(root, rel)
  const head = assertRevision(abs, fileName, body?.expectedRevision)
  const beforeData = readShotlist(abs).data
  const shots = beforeData.shots.map((shot) => ({ ...shot }))

  if (body?.shotEdits !== undefined) {
    if (!Array.isArray(body.shotEdits)) throw new ValidationError('shotEdits: нужен массив')
    for (const edit of body.shotEdits) {
      const id = edit?.id === undefined || edit?.id === null ? '' : String(edit.id).trim()
      if (!id) throw new ValidationError('shotEdits: у правки нет id кадра')
      if (!edit?.set || typeof edit.set !== 'object' || Array.isArray(edit.set)) throw new ValidationError(`shotEdits #${id}: нет объекта set`)
      const index = shots.findIndex((shot) => String(shot.id) === id)
      if (index < 0) throw new ValidationError(`shotEdits: кадр #${id} не найден`)
      for (const [field, value] of Object.entries(edit.set)) {
        if (!SHOT_FIELDS.has(field)) throw new ValidationError(`shotEdits #${id}: поле «${field}» нельзя править (доступны: ${[...SHOT_FIELDS].join(', ')})`)
        if (value === null || value === undefined) delete shots[index][field]
        else shots[index][field] = value
      }
    }
  }
  if (body?.removeShotIds !== undefined) {
    if (!Array.isArray(body.removeShotIds)) throw new ValidationError('removeShotIds: нужен массив id')
    const remove = new Set(body.removeShotIds.map((id) => String(id)))
    for (const id of remove) {
      if (!shots.some((shot) => String(shot.id) === id)) throw new ValidationError(`removeShotIds: кадр #${id} не найден`)
    }
    for (let i = shots.length - 1; i >= 0; i -= 1) {
      if (remove.has(String(shots[i].id))) shots.splice(i, 1)
    }
  }
  if (body?.addShots !== undefined) {
    if (!Array.isArray(body.addShots)) throw new ValidationError('addShots: нужен массив кадров')
    for (const raw of body.addShots) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ValidationError('addShots: каждый кадр — объект')
      if (shots.some((shot) => String(shot.id) === String(raw.id))) throw new ValidationError(`addShots: кадр #${raw.id} уже есть`)
      shots.push({ ...raw })
    }
  }

  const payload = { shots }
  const settings = body?.settings
  if (settings !== undefined) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new ValidationError('settings: нужен объект')
    for (const key of Object.keys(settings)) {
      if (!SETTINGS.has(key)) throw new ValidationError(`settings: поле «${key}» нельзя править (доступны: ${[...SETTINGS].join(', ')})`)
    }
    for (const key of Object.keys(settings)) payload[key] = settings[key]
  }

  const saved = saveShotlist(abs, fileName, payload)
  const after = readShotlist(abs)
  const next = fileRevision(abs, fileName)
  const diff = diffSnapshots(beforeData, after.data)
  const text = summarizeDiff(diff)
  const actor = normalizeActor(actorValue, 'agent')
  appendActivity(abs, { actor, action: 'agent-edit', summary: text, revision: next.revision })
  return {
    ok: true, fileName, revision: next.revision, updatedAt: next.updatedAt,
    backup: saved.backup, summary: saved.summary, changes: diff, text,
  }
}

export function projectActivityInfo(root, rel) {
  const { abs, fileName } = openProjectFolder(root, rel)
  return { abs, fileName }
}

export function revisionPayload(root, rel) {
  const { abs, fileName } = projectActivityInfo(root, rel)
  const head = fileRevision(abs, fileName)
  return { revision: head.revision, updatedAt: head.updatedAt }
}
