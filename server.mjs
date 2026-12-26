// Локальный «AI Video Maker»: только 127.0.0.1, без внешних зависимостей и без выхода в сеть.

import http from 'node:http'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'
import { spawn } from 'node:child_process'
import { ROOT, STUDIO, ValidationError, ConflictError, resolveInside } from './lib/paths.mjs'
import { findShotlistName, readShotlist, saveShotlist } from './lib/shotlist.mjs'
import { listProjects, createOrder, deleteOrder } from './lib/orders.mjs'
import { listVideoFiles, runVideoQa } from './lib/qa.mjs'
import { savePhoto, PHOTO_MAX_BYTES, saveAttachment, FILE_MAX_BYTES } from './lib/photos.mjs'
import { inferStylePreset, publicStyles } from './lib/styles.mjs'
import { buildPromptsForProject } from './lib/build-service.mjs'
import { createAgentTask } from './lib/agent-task.mjs'
import { publicShotTypes, SHOT_TYPE_GROUPS } from './lib/shot-types.mjs'
import { suggestShotTypes } from './lib/shot-suggest.mjs'
import { createRefineRequest } from './lib/refine-request.mjs'
import { createDraftRequest } from './lib/draft-request.mjs'
import { fileRevision } from './lib/revision.mjs'
import { appendActivity, diffSnapshots, normalizeActor, readActivity, summarizeDiff } from './lib/activity.mjs'
import { applyProjectPatch, assertRevision, openProjectFolder, revisionPayload } from './lib/agent-edit.mjs'
import { undoProject, redoProject } from './lib/undo.mjs'
import { getService, publicServices } from './lib/services.mjs'
import { listProjectTasks, readProjectTask } from './lib/tasks.mjs'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 4318
const MAX_BODY_BYTES = 1024 * 1024
const MEDIA_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.flac': 'audio/flac', '.opus': 'audio/ogg', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mkv': 'video/x-matroska', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
const PUBLIC_DIR = join(STUDIO, 'public')
const CACHE_DIR = join(STUDIO, 'cache')
const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/state.js': ['state.js', 'text/javascript; charset=utf-8'],
  '/lib.js': ['lib.js', 'text/javascript; charset=utf-8'],
  '/projects.js': ['projects.js', 'text/javascript; charset=utf-8'],
  '/agent-task.js': ['agent-task.js', 'text/javascript; charset=utf-8'],
  '/dashboard.js': ['dashboard.js', 'text/javascript; charset=utf-8'],
  '/shot-card.js': ['shot-card.js', 'text/javascript; charset=utf-8'],
  '/shot-preview.js': ['shot-preview.js', 'text/javascript; charset=utf-8'],
  '/shot-picker.js': ['shot-picker.js', 'text/javascript; charset=utf-8'],
  '/idea-help.js': ['idea-help.js', 'text/javascript; charset=utf-8'],
  '/fit.js': ['fit.js', 'text/javascript; charset=utf-8'],
  '/target.js': ['target.js', 'text/javascript; charset=utf-8'],
  '/services.js': ['services.js', 'text/javascript; charset=utf-8'],
  '/draft.js': ['draft.js', 'text/javascript; charset=utf-8'],
  '/qa.js': ['qa.js', 'text/javascript; charset=utf-8'],
  '/command.js': ['command.js', 'text/javascript; charset=utf-8'],
  '/activity.js': ['activity.js', 'text/javascript; charset=utf-8'],
  '/draft.js': ['draft.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/favicon.ico': ['favicon.ico', 'image/x-icon'],
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(text)
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new ValidationError('тело запроса больше 1 МБ'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new ValidationError('тело запроса — не JSON'))
      }
    })
    req.on('error', () => reject(new Error('обрыв запроса')))
  })
}

function readBuffer(req, maxBytes, tooBigMessage) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new ValidationError(tooBigMessage))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', () => reject(new Error('обрыв запроса')))
  })
}

function serveStatic(res, pathname) {
  if (pathname.startsWith('/cache/')) {
    const rel = pathname.slice('/cache/'.length)
    const abs = resolveInside(CACHE_DIR, rel, 'кэш')
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      sendText(res, 404, 'нет файла')
      return true
    }
    const mime = extname(abs).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg'
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' })
    res.end(readFileSync(abs))
    return true
  }
  const entry = STATIC_FILES[pathname]
  if (!entry) return false
  res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store' })
  res.end(readFileSync(join(PUBLIC_DIR, entry[0])))
  return true
}

function projectPayload(rel) {
  const abs = resolveInside(ROOT, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const { fileName, data, summary } = readShotlist(abs)
  const rev = fileRevision(abs, fileName)
  const lastEdit = readActivity(abs)[0] || null
  return {
    rel,
    fileName,
    project: typeof data.project === 'string' ? data.project : '',
    shots: data.shots,
    targetDuration: Number.isFinite(data.targetDuration) ? data.targetDuration : null,
    stylePreset: inferStylePreset(data),
    kind: data.kind === 'order' || data.kind === 'project' ? data.kind : (rel.startsWith('Заказы/') ? 'order' : 'project'),
    service: getService(data.service)?.id || null,
    services: publicServices(),
    tasks: listProjectTasks(ROOT, rel),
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

function actorOf(req, fallback = 'owner', body = null) {
  return normalizeActor(req.headers['x-studio-actor'] || body?.actor, fallback)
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

async function handleApi(req, res, url) {
  const route = `${req.method} ${url.pathname}`
  if (route === 'GET /api/health') return sendJson(res, 200, { ok: true, folder: 'ИИ -контент' })
  if (route === 'GET /api/projects') return sendJson(res, 200, { ...listProjects(ROOT), services: publicServices() })
  if (route === 'GET /api/videos') return sendJson(res, 200, { videos: listVideoFiles(ROOT) })
  if (route === 'GET /api/project') {
    const rel = url.searchParams.get('rel') || ''
    return sendJson(res, 200, projectPayload(rel))
  }
  if (route === 'GET /api/revision') {
    const rel = url.searchParams.get('rel') || ''
    const { abs } = openProjectFolder(ROOT, rel)
    const head = revisionPayload(ROOT, rel)
    return sendJson(res, 200, { ...head, lastEdit: readActivity(abs)[0] || null })
  }
  if (route === 'GET /api/task') {
    const rel = url.searchParams.get('rel') || ''
    const name = url.searchParams.get('name') || ''
    return sendJson(res, 200, { ok: true, ...readProjectTask(ROOT, rel, name) })
  }
  if (route === 'GET /api/activity') {
    const rel = url.searchParams.get('rel') || ''
    const { abs } = openProjectFolder(ROOT, rel)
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
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    return sendJson(res, 200, applyProjectPatch(ROOT, rel, body, actorOf(req, 'agent', body)))
  }
  if (route === 'POST /api/project/undo') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    return sendJson(res, 200, undoProject(ROOT, rel, body, actorOf(req, 'agent', body)))
  }
  if (route === 'POST /api/project/redo') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    return sendJson(res, 200, redoProject(ROOT, rel, body, actorOf(req, 'agent', body)))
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
  if (route === 'POST /api/app/quit') {
    sendJson(res, 200, { ok: true, bye: true })
    setTimeout(() => {
      server.close(() => process.exit(0))
      setTimeout(() => process.exit(0), 500)
    }, 80)
    return
  }
  if (route === 'POST /api/orders') {
    const body = await readJson(req)
    const created = createOrder(ROOT, body)
    return sendJson(res, 201, { ok: true, ...created })
  }
  if (route === 'DELETE /api/orders') {
    const rel = url.searchParams.get('rel') || ''
    const deleted = deleteOrder(ROOT, rel)
    return sendJson(res, 200, { ok: true, ...deleted })
  }
  if (route === 'GET /api/media') {
    const rel = url.searchParams.get('rel') || ''
    const abs = resolveInside(ROOT, rel, 'файл')
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new ValidationError('файл не найден')
    const mime = MEDIA_MIME[extname(abs).toLowerCase()]
    if (!mime) throw new ValidationError('этот тип файла нельзя открыть в браузере')
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    res.end(readFileSync(abs))
    return
  }
  if (route === 'POST /api/photos') {
    const rel = url.searchParams.get('rel') || ''
    const shotId = url.searchParams.get('shot') || ''
    const name = url.searchParams.get('name') || 'фото'
    const projectAbs = resolveInside(ROOT, rel, 'проект')
    if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
    if (typeof shotId !== 'string' || !shotId.trim() || shotId.trim().length > 20) throw new ValidationError('не указан кадр для фото')
    const buffer = await readBuffer(req, PHOTO_MAX_BYTES, 'фото больше 8 МБ — уменьши размер')
    const photo = savePhoto(projectAbs, shotId, name, buffer)
    return sendJson(res, 201, { ok: true, photo })
  }
  if (route === 'POST /api/files') {
    const rel = url.searchParams.get('rel') || ''
    const shotId = url.searchParams.get('shot') || ''
    const name = url.searchParams.get('name') || 'файл'
    const projectAbs = resolveInside(ROOT, rel, 'проект')
    if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
    if (typeof shotId !== 'string' || !shotId.trim() || shotId.trim().length > 20) throw new ValidationError('не указан кадр для файла')
    const buffer = await readBuffer(req, FILE_MAX_BYTES, 'файл больше 25 МБ — уменьши или обрежь')
    const saved = saveAttachment(projectAbs, shotId, name, buffer)
    return sendJson(res, 201, { ok: true, file: saved })
  }
  if (route === 'POST /api/qa') {
    const body = await readJson(req)
    const rel = typeof body?.rel === 'string' ? body.rel : ''
    const abs = resolveInside(ROOT, rel, 'файл')
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new ValidationError('файл не найден')
    mkdirSync(CACHE_DIR, { recursive: true })
    const result = runVideoQa(abs, rel, CACHE_DIR)
    return sendJson(res, 200, { ok: true, ...result })
  }
  return sendJson(res, 404, { error: 'неизвестный адрес API' })
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`)
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url)
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'только чтение')
    let pathname
    try {
      pathname = decodeURIComponent(url.pathname)
    } catch {
      return sendText(res, 400, 'битый адрес')
    }
    if (serveStatic(res, pathname)) return
    sendText(res, 404, 'не найдено')
  } catch (error) {
    if (res.headersSent) return
    if (error instanceof ConflictError) return sendJson(res, 409, { error: error.message, ...error.data })
    if (error instanceof ValidationError) return sendJson(res, 400, { error: error.message })
    console.error('[AI Video Maker] ошибка:', error.message)
    sendJson(res, 500, { error: 'ошибка сервера; подробности — в окне запуска' })
  }
})

function openBrowser(target) {
  const [cmd, args] = process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', target]]
    : process.platform === 'darwin' ? ['open', [target]] : ['xdg-open', [target]]
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true })
    child.unref()
  } catch {
    console.log('Браузер не открылся сам — открой адрес вручную.')
  }
}

function openAppWindow(target) {
  const candidates = [
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ]
  const exe = candidates.find((p) => existsSync(p))
  if (!exe) return openBrowser(target)
  const profileDir = join(process.env.LOCALAPPDATA || join(process.env.USERPROFILE || '.', 'AppData', 'Local'), 'AI-Video-Maker', 'browser')
  mkdirSync(profileDir, { recursive: true })
  try {
    const child = spawn(exe, [
      `--app=${target}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-features=msEdgeFirstRunExperience',
      '--window-size=1440,920',
    ], { stdio: 'ignore', detached: true })
    child.unref()
  } catch {
    openBrowser(target)
  }
}

function launchRequested(target) {
  if (process.argv.includes('--app')) openAppWindow(target)
  else if (process.argv.includes('--open')) openBrowser(target)
}

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    const url = `http://${HOST}:${PORT}/`
    if (process.argv.includes('--app') || process.argv.includes('--open')) {
      launchRequested(url)
      process.exit(0)
    }
    console.error(`Порт ${PORT} уже занят — возможно, AI Video Maker уже открыт: ${url}`)
  } else {
    console.error('Сервер не запустился:', error.message)
  }
  process.exitCode = 1
})

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/`
  console.log(`AI Video Maker: ${url}`)
  console.log('Остановить: Ctrl+C в этом окне.')
  launchRequested(url)
})
