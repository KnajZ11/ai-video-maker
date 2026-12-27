// Статические файлы оболочки, медиа-типы и кэш контактных листов/PDF.

import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { STUDIO, resolveInside } from './paths.mjs'

export const PUBLIC_DIR = join(STUDIO, 'public')
export const CACHE_DIR = join(STUDIO, 'cache')

export const MEDIA_MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.flac': 'audio/flac', '.opus': 'audio/ogg', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mkv': 'video/x-matroska', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

function js(name) {
  return [name, 'text/javascript; charset=utf-8']
}

export const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': js('app.js'),
  '/about.js': js('about.js'),
  '/state.js': js('state.js'),
  '/lib.js': js('lib.js'),
  '/projects.js': js('projects.js'),
  '/project-session.js': js('project-session.js'),
  '/project-view.js': js('project-view.js'),
  '/project-actions.js': js('project-actions.js'),
  '/assets-panel.js': js('assets-panel.js'),
  '/generations.js': js('generations.js'),
  '/reviews.js': js('reviews.js'),
  '/export-modal.js': js('export-modal.js'),
  '/agent-task.js': js('agent-task.js'),
  '/dashboard.js': js('dashboard.js'),
  '/shot-card.js': js('shot-card.js'),
  '/shot-preview.js': js('shot-preview.js'),
  '/shot-picker.js': js('shot-picker.js'),
  '/idea-help.js': js('idea-help.js'),
  '/fit.js': js('fit.js'),
  '/target.js': js('target.js'),
  '/services.js': js('services.js'),
  '/draft.js': js('draft.js'),
  '/reference-modal.js': js('reference-modal.js'),
  '/qa.js': js('qa.js'),
  '/command.js': js('command.js'),
  '/activity.js': js('activity.js'),
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  '/sw.js': js('sw.js'),
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/favicon.ico': ['favicon.ico', 'image/x-icon'],
}

function cacheFile(res, cacheDir, pathname) {
  const rel = pathname.slice('/cache/'.length)
  const abs = resolveInside(cacheDir, rel, 'кэш')
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end('нет файла')
    return
  }
  const mime = extname(abs).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg'
  res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' })
  res.end(readFileSync(abs))
}

export function serveStatic(res, pathname, cacheDir = CACHE_DIR) {
  if (pathname.startsWith('/cache/')) {
    cacheFile(res, cacheDir, pathname)
    return true
  }
  const entry = STATIC_FILES[pathname]
  if (!entry) return false
  res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store' })
  res.end(readFileSync(join(PUBLIC_DIR, entry[0])))
  return true
}
