// PDF из локального HTML через headless Edge/Chrome: без сети и без внешних библиотек.

import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { STUDIO } from './paths.mjs'
import { findBrowserExecutable } from './app-window.mjs'

const CACHE_DIR = join(STUDIO, 'cache', 'pdf')
const MAX_PDF_BYTES = 25 * 1024 * 1024
const PDF_TIMEOUT_MS = 45000

export function renderPdfFromHtml(html) {
  const exe = findBrowserExecutable()
  if (!exe) throw new Error('не найден Edge или Chrome для сборки PDF')
  mkdirSync(CACHE_DIR, { recursive: true })
  const dir = join(CACHE_DIR, randomUUID().slice(0, 12))
  mkdirSync(dir, { recursive: true })
  const htmlPath = join(dir, 'plan.html')
  const pdfPath = join(dir, 'plan.pdf')
  try {
    writeFileSync(htmlPath, html, 'utf8')
    const result = spawnSync(exe, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--no-pdf-header-footer',
      `--user-data-dir=${join(dir, 'profile')}`, `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href,
    ], { encoding: 'utf8', timeout: PDF_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 })
    if (result.error) throw result.error
    if (!existsSync(pdfPath)) throw new Error(String(result.stderr || result.stdout || 'браузер не создал PDF').trim().slice(0, 200))
    const buffer = readFileSync(pdfPath)
    if (buffer.length < 500 || buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw new Error('файл не похож на PDF')
    if (buffer.length > MAX_PDF_BYTES) throw new Error('PDF больше 25 МБ')
    return buffer
  } finally {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* временную папку уберёт система */ }
  }
}
