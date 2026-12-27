// Локальный API AI Video Maker: проекты, заказы, правки, задания, медиа и приёмка.

import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { extname } from 'node:path'
import { ROOT, ValidationError, resolveInside } from './paths.mjs'
import { readShotlist, saveShotlist } from './shotlist.mjs'
import { listProjects, createOrder, deleteOrder } from './orders.mjs'
import { listVideoFiles, runVideoQa } from './qa.mjs'
import { savePhoto, PHOTO_MAX_BYTES, saveAttachment, FILE_MAX_BYTES } from './photos.mjs'
import { inferStylePreset, publicStyles } from './styles.mjs'
import { buildPromptsForProject } from './build-service.mjs'
import { createAgentTask } from './agent-task.mjs'
import { publicShotTypes, SHOT_TYPE_GROUPS } from './shot-types.mjs'
import { suggestShotTypes } from './shot-suggest.mjs'
import { createRefineRequest } from './refine-request.mjs'
import { createDraftRequest } from './draft-request.mjs'
import { createReferenceRequest } from './reference-request.mjs'
import { fileRevision } from './revision.mjs'
import { appendActivity, diffSnapshots, readActivity, summarizeDiff } from './activity.mjs'
import { applyProjectPatch, assertRevision, openProjectFolder, revisionPayload } from './agent-edit.mjs'
import { undoProject, redoProject } from './undo.mjs'
import { getService, publicServices } from './services.mjs'
import { listProjectTasks } from './tasks.mjs'
import { listProjectAssets } from './assets.mjs'
import { readReviews } from './reviews.mjs'
import { readGenerations } from './generations.mjs'
import { listExamples } from './examples.mjs'
import { publicQaProfiles, qaProfile } from './qa-profiles.mjs'
import { sendJson, readJson, readBuffer, actorOf } from './http.mjs'
import { CACHE_DIR, MEDIA_MIME } from './static.mjs'
import { handleFeatureApi } from './api-features.mjs'
import { versionInfo } from './version.mjs'

export function projectPayload(rel) {
  const abs = resolveInside(ROOT, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const { fileName, data, summary } = readShotlist(abs)
  const rev = fileRevision(abs, fileName)
  const lastEdit = readActivity(abs)[0] || null
  const assetLibrary = listProjectAssets(ROOT, rel)
  const generations = readGenerations(abs)
  return {
    rel, fileName,
    project: typeof data.project === 'string' ? data.project : '',
    shots: data.shots,
    targetDuration: Number.isFinite(data.targetDuration) ? data.targetDuration : null,
    stylePreset: inferStylePreset(data),
    kind: data.kind === 'order' || data.kind === 'project' ? data.kind : (rel.startsWith('Заказы/') ? 'order' : 'project'),
    service: getService(data.service)?.id || null,
    services: publicServices(),
    tasks: listProjectTasks(ROOT, rel),
    assets: assetLibrary.assets,
    assetCounts: assetLibrary.counts,
    reviews: readReviews(abs),
    generations: { ...generations, entries: generations.entries.slice(0, 20) },
    agentTask: data.agentTask && typeof data.agentTask === 'object' ? data.agentTask : null,
    styles: publicStyles(),
    shotTypes: publicShotTypes(),
    shotTypeGroups: SHOT_TYPE_GROUPS,
    styleText: typeof data.style === 'string' ? data.style : '',
    summary,
    meta: { size: data.size ?? null, fps: data.fps ?? null },
    revision: rev.revision,
    updatedAt: rev.updatedAt,
    lastEdit,
  }
}

function logProjectEdit(abs, fileName, beforeData, saved, actor, action) {
  const after = readShotlist(abs)
  const next = fileRevision(abs, fileName)
  const diff = diffSnapshots(beforeData, after.data)
  const text = summarizeDiff(diff)
  const hasChanges = diff.added.length + diff.removed.length + diff.changed.length + diff.settings.length > 0
  const lastEdit = hasChanges ? appendActivity(abs, { actor, action, summary: text, revision: next.revision }) : null
  return { saved, after, revision: next.revision, updatedAt: next.updatedAt, diff, text, lastEdit }
}

export async function handleApi(req, res, url, options = {}) {
  const route = `${req.method} ${url.pathname}`
  if (await handleFeatureApi(req, res, url, route)) return
  if (route === 'GET /api/health') return sendJson(res, 200, { ok: true, folder: 'ИИ -контент', ...versionInfo() })
  if (route === 'GET /api/projects') {
    return sendJson(res, 200, { ...listProjects(ROOT), services: publicServices(), examples: listExamples(ROOT) })
  }
  if (route === 'GET /api/videos') {
    return sendJson(res, 200, { videos: listVideoFiles(ROOT), profiles: publicQaProfiles() })
  }
  if (route === 'GET /api/project') {
    return sendJson(res, 200, projectPayload(url.searchParams.get('rel') || ''))
  }
  if (route === 'GET /api/revision') {
    const rel = url.searchParams.get('rel') || ''
    const { abs } = openProjectFolder(ROOT, rel)
    const head = revisionPayload(ROOT, rel)
    return sendJson(res, 200, { ...head, lastEdit: readActivity(abs)[0] || null })
  }
  if (route === 'GET /api/activity') {
    const { abs } = openProjectFolder(ROOT, url.searchParams.get('rel') || '')
    return sendJson(res, 200, { events: readActivity(abs) })
  }
  if (route === 'PUT /api/project') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    const { abs, fileName } = openProjectFolder(ROOT, rel)
    assertRevision(abs, fileName, body?.expectedRevision)
    const beforeData = readShotlist(abs).data
    const payload = { shots: body?.shots }
    for (const key of ['targetDuration', 'stylePreset', 'project', 'kind', 'service']) {
      if (body && Object.prototype.hasOwnProperty.call(body, key)) payload[key] = body[key]
    }
    const saved = saveShotlist(abs, fileName, payload)
    const resEdit = logProjectEdit(abs, fileName, beforeData, saved, actorOf(req, 'owner', body), 'save')
    return sendJson(res, 200, { ok: true, ...resEdit.saved, revision: resEdit.revision, updatedAt: resEdit.updatedAt, lastEdit: resEdit.lastEdit })
  }
  if (route === 'PATCH /api/project') {
    const body = await readJson(req)
    return sendJson(res, 200, applyProjectPatch(ROOT, url.searchParams.get('rel') || '', body, actorOf(req, 'agent', body)))
  }
  if (route === 'POST /api/project/undo' || route === 'POST /api/project/redo') {
    const body = await readJson(req)
    const fn = route.endsWith('/undo') ? undoProject : redoProject
    return sendJson(res, 200, fn(ROOT, url.searchParams.get('rel') || '', body, actorOf(req, 'agent', body)))
  }
  if (route === 'POST /api/build-prompts') {
    const rel = url.searchParams.get('rel') || ''
    const result = buildPromptsForProject(ROOT, rel)
    const { abs, fileName } = openProjectFolder(ROOT, rel)
    const next = fileRevision(abs, fileName)
    const skipped = result.skippedCount ? `; пропущены #${result.skipped.join(', #')}` : ''
    const lastEdit = appendActivity(abs, {
      actor: actorOf(req, 'owner'), action: 'build-prompts', revision: next.revision,
      summary: `собраны промпты: ${result.updated} кадр(ов)${skipped}`,
    })
    return sendJson(res, 200, { ...result, revision: next.revision, updatedAt: next.updatedAt, lastEdit })
  }
  if (route === 'POST /api/agent-task') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    const result = createAgentTask(ROOT, rel, body)
    const { abs, fileName } = openProjectFolder(ROOT, rel)
    const next = fileRevision(abs, fileName)
    const lastEdit = appendActivity(abs, {
      actor: actorOf(req, 'owner', body), action: 'agent-task', revision: next.revision,
      summary: `задание агенту «${result.title}» · все кадры в работе`,
    })
    return sendJson(res, 201, { ...result, revision: next.revision, updatedAt: next.updatedAt, lastEdit })
  }
  if (route === 'POST /api/shot-suggest') {
    const body = await readJson(req)
    const suggestions = suggestShotTypes({
      idea: typeof body?.idea === 'string' ? body.idea : '',
      duration: body?.duration ?? null,
      block: typeof body?.block === 'string' ? body.block : '',
      limit: body?.limit ?? 3,
    })
    return sendJson(res, 200, { ok: true, suggestions })
  }
  if (route === 'POST /api/refine-request') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    const result = createRefineRequest(ROOT, rel, body)
    const { abs } = openProjectFolder(ROOT, rel)
    appendActivity(abs, {
      actor: actorOf(req, 'owner', body), action: 'refine-request',
      summary: `заявка агенту: доработать описание кадра #${result.shotId}`,
    })
    return sendJson(res, 201, result)
  }
  if (route === 'POST /api/draft-request') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    const result = createDraftRequest(ROOT, rel, body)
    const { abs, fileName } = openProjectFolder(ROOT, rel)
    const next = fileRevision(abs, fileName)
    const lastEdit = appendActivity(abs, {
      actor: actorOf(req, 'owner', body), action: 'draft-request', revision: next.revision,
      summary: `заявка на черновик: ${result.file}`,
    })
    return sendJson(res, 201, { ...result, revision: next.revision, updatedAt: next.updatedAt, lastEdit })
  }
  if (route === 'POST /api/reference-request') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    const result = createReferenceRequest(ROOT, rel, body)
    const { abs, fileName } = openProjectFolder(ROOT, rel)
    const next = fileRevision(abs, fileName)
    const lastEdit = appendActivity(abs, {
      actor: actorOf(req, 'owner', body), action: 'reference-request', revision: next.revision,
      summary: `заявка агенту: разбор референса${result.ref ? ` (${result.ref.slice(0, 80)})` : ''}`,
    })
    return sendJson(res, 201, { ...result, revision: next.revision, updatedAt: next.updatedAt, lastEdit })
  }
  if (route === 'POST /api/app/quit') {
    sendJson(res, 200, { ok: true, bye: true })
    setTimeout(() => options.onQuit?.(), 80)
    return
  }
  if (route === 'POST /api/orders') {
    return sendJson(res, 201, { ok: true, ...createOrder(ROOT, await readJson(req)) })
  }
  if (route === 'DELETE /api/orders') {
    return sendJson(res, 200, { ok: true, ...deleteOrder(ROOT, url.searchParams.get('rel') || '') })
  }
  if (route === 'GET /api/media') {
    const abs = resolveInside(ROOT, url.searchParams.get('rel') || '', 'файл')
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new ValidationError('файл не найден')
    const mime = MEDIA_MIME[extname(abs).toLowerCase()]
    if (!mime) throw new ValidationError('этот тип файла нельзя открыть в браузере')
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    res.end(readFileSync(abs))
    return
  }
  if (route === 'POST /api/photos' || route === 'POST /api/files') {
    const isPhoto = route.endsWith('/photos')
    const rel = url.searchParams.get('rel') || ''
    const shotId = url.searchParams.get('shot') || ''
    const name = url.searchParams.get('name') || (isPhoto ? 'фото' : 'файл')
    const projectAbs = resolveInside(ROOT, rel, 'проект')
    if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
    if (typeof shotId !== 'string' || !shotId.trim() || shotId.trim().length > 20) {
      throw new ValidationError(isPhoto ? 'не указан кадр для фото' : 'не указан кадр для файла')
    }
    const buffer = await readBuffer(req, isPhoto ? PHOTO_MAX_BYTES : FILE_MAX_BYTES,
      isPhoto ? 'фото больше 8 МБ — уменьши размер' : 'файл больше 25 МБ — уменьши или обрежь')
    if (isPhoto) return sendJson(res, 201, { ok: true, photo: savePhoto(projectAbs, shotId, name, buffer) })
    return sendJson(res, 201, { ok: true, file: saveAttachment(projectAbs, shotId, name, buffer) })
  }
  if (route === 'POST /api/qa') {
    const body = await readJson(req)
    const rel = typeof body?.rel === 'string' ? body.rel : ''
    const abs = resolveInside(ROOT, rel, 'файл')
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new ValidationError('файл не найден')
    mkdirSync(CACHE_DIR, { recursive: true })
    const profile = qaProfile(body?.profile || body?.service || 'reel')
    return sendJson(res, 200, { ok: true, ...runVideoQa(abs, rel, CACHE_DIR, profile.id) })
  }
  return sendJson(res, 404, { error: 'неизвестный адрес API' })
}
