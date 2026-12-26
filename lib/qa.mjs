// Приёмка видео: ffprobe, громкость ebur128, faststart по атомам MP4, контактный лист.

import { spawnSync } from 'node:child_process'
import { existsSync, statSync, openSync, readSync, closeSync, mkdirSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { findFfmpeg, findFfprobe } from '../../lib/ffmpeg.mjs'
import { ValidationError, toPosixRel } from './paths.mjs'
import { qaProfile } from './qa-profiles.mjs'

const MAX_ATOMS = 64
const PROBE_TIMEOUT_MS = 30000
const LOUDNESS_TIMEOUT_MS = 180000
const SHEET_TIMEOUT_MS = 120000
const VIDEO_EXT_RE = /\.(mp4|mov|mkv|webm)$/i
const SKIP_DIRS = new Set(['node_modules', 'cache', 'probe', '__pycache__', 'материалы', 'инструменты', 'методички', '.git'])

export function parseRatio(value) {
  if (typeof value !== 'string' || !value.includes('/')) return null
  const [num, den] = value.split('/').map(Number)
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null
  return num / den
}

export function parseLoudness(text) {
  if (typeof text !== 'string') return null
  const summaryAt = text.lastIndexOf('Summary:')
  const block = summaryAt >= 0 ? text.slice(summaryAt) : text
  const i = block.match(/\bI:\s*(-?(?:\d+(?:\.\d+)?|inf))\s*LUFS/i)
  const p = block.match(/\bPeak:\s*(-?(?:\d+(?:\.\d+)?|inf))\s*dBFS/i)
  const toNum = (m) => {
    if (!m) return null
    if (/inf/i.test(m[1])) return -Infinity
    const n = Number(m[1])
    return Number.isFinite(n) ? n : null
  }
  if (!i && !p) return null
  return { integrated: toNum(i), peak: toNum(p) }
}

export function probeMedia(ffprobe, filePath) {
  const r = spawnSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', filePath], {
    encoding: 'utf8',
    timeout: PROBE_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
  })
  if (r.error || r.status !== 0) {
    throw new ValidationError('ffprobe не смог прочитать файл: ' + String(r.stderr || r.error?.message || 'неизвестная ошибка').trim().slice(0, 200))
  }
  try {
    return JSON.parse(r.stdout)
  } catch (error) {
    throw new ValidationError('ffprobe вернул не JSON: ' + error.message)
  }
}

export function measureLoudness(ffmpeg, filePath) {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-nostdin', '-i', filePath, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], {
    encoding: 'utf8',
    timeout: LOUDNESS_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  })
  const parsed = parseLoudness(r.stderr || '')
  if (!parsed) return null
  return parsed
}

// Читает заголовки верхнеуровневых MP4-атомов и говорит, стоит ли moov раньше mdat.
export function inspectAtoms(filePath) {
  const fileSize = statSync(filePath).size
  const fd = openSync(filePath, 'r')
  let pos = 0
  let moovOffset = null
  let mdatOffset = null
  try {
    for (let count = 0; count < MAX_ATOMS && pos + 8 <= fileSize; count += 1) {
      const head = Buffer.alloc(16)
      const read = readSync(fd, head, 0, 16, pos)
      if (read < 8) break
      let size = head.readUInt32BE(0)
      const type = head.toString('latin1', 4, 8)
      if (size === 1) {
        if (read < 16) break
        size = Number(head.readBigUInt64BE(8))
      } else if (size === 0) {
        size = fileSize - pos
      }
      if (size < 8) break
      if (type === 'moov' && moovOffset === null) moovOffset = pos
      if (type === 'mdat' && mdatOffset === null) mdatOffset = pos
      if (moovOffset !== null && mdatOffset !== null) break
      pos += size
    }
  } finally {
    closeSync(fd)
  }
  const faststart = moovOffset !== null && mdatOffset !== null ? moovOffset < mdatOffset : null
  return { moovOffset, mdatOffset, faststart }
}

function add(check, id, label, status, detail) {
  check.push({ id, label, status, detail })
}

function videoChecks(checks, video, profile) {
  if (!video) {
    add(checks, 'video', 'Видеодорожка', 'fail', 'видеопоток не найден')
    return
  }
  const resOk = profile.resolutions.some(([width, height]) => video.width === width && video.height === height)
  add(checks, 'resolution', profile.resolutionLabel, resOk ? 'ok' : 'fail', `${video.width}×${video.height}`)

  const fps = parseRatio(video.avg_frame_rate) ?? parseRatio(video.r_frame_rate)
  const fpsOk = profile.fps !== undefined && profile.fps !== null
    ? fps !== null && Math.abs(fps - profile.fps) < profile.fpsTolerance
    : fps !== null && fps >= profile.fpsRange[0] && fps <= profile.fpsRange[1]
  add(checks, 'fps', profile.fpsLabel, fpsOk ? 'ok' : 'fail', fps === null ? 'не определено' : `${fps.toFixed(2)} fps`)

  add(checks, 'vcodec', 'Видео H.264', video.codec_name === 'h264' ? 'ok' : 'fail', `${video.codec_name || '—'}${video.profile ? ' (' + video.profile + ')' : ''}`)
  add(checks, 'pix_fmt', 'Пиксели yuv420p', video.pix_fmt === 'yuv420p' ? 'ok' : 'fail', video.pix_fmt || '—')

  const colorParts = [video.color_space, video.color_transfer, video.color_primaries]
  const colorOk = video.color_range === 'tv' && colorParts.every((v) => v === 'bt709')
  const colorMissing = !video.color_range && colorParts.every((v) => !v)
  add(checks, 'color', 'Цвет: tv / bt709', colorOk ? 'ok' : colorMissing ? 'warn' : 'fail',
    `${video.color_range || '—'} / ${colorParts.map((v) => v || '—').join(', ')}`)
}

function audioChecks(checks, audio, profile) {
  if (!audio) {
    add(checks, 'audio', 'Звук AAC 48 кГц', profile.audioRequired ? 'fail' : 'ok',
      profile.audioRequired ? 'аудиодорожка не найдена' : 'дорожки нет — для этой услуги звук не обязателен')
    return
  }
  const rateOk = Number(audio.sample_rate) === 48000
  const ok = audio.codec_name === 'aac' && rateOk
  add(checks, 'audio', 'Звук AAC 48 кГц', ok ? 'ok' : 'fail', `${audio.codec_name || '—'} ${audio.sample_rate || '—'} Гц, ${audio.channels ?? '—'} кан.`)
}

function loudnessChecks(checks, loudness, profile) {
  const i = loudness?.integrated
  const p = loudness?.peak
  if (!profile.audioRequired && !Number.isFinite(i) && !Number.isFinite(p)) {
    add(checks, 'loudness', 'Громкость −14 LUFS ± 0,5', 'ok', 'звука нет — не проверяется')
    add(checks, 'peak', 'Пик ≤ −1,5 dBTP', 'ok', 'звука нет — не проверяется')
    return
  }
  const iOk = Number.isFinite(i) && Math.abs(i + 14) <= 0.5
  add(checks, 'loudness', 'Громкость −14 LUFS ± 0,5', iOk ? 'ok' : 'fail', Number.isFinite(i) ? `${i.toFixed(1)} LUFS` : 'нет данных')
  const pOk = Number.isFinite(p) && p <= -1.5 + 0.005
  add(checks, 'peak', 'Пик ≤ −1,5 dBTP', pOk ? 'ok' : 'fail', Number.isFinite(p) ? `${p.toFixed(1)} dBTP` : 'нет данных')
}

export function evaluateVideo(probe, loudness, atoms, profileInput = 'reel') {
  const profile = qaProfile(profileInput)
  const video = probe.streams?.find((s) => s.codec_type === 'video')
  const audio = probe.streams?.find((s) => s.codec_type === 'audio')
  const checks = []
  videoChecks(checks, video, profile)
  audioChecks(checks, audio, profile)
  const fast = atoms.faststart
  add(checks, 'faststart', 'Faststart (moov до mdat)', fast === true ? 'ok' : fast === false ? 'fail' : 'warn',
    fast === true ? 'moov в начале' : fast === false ? 'moov после mdat' : 'не определено')
  const duration = Number(probe.format?.duration ?? video?.duration)
  const durOk = Number.isFinite(duration) && duration >= profile.minSec && duration <= profile.maxSec
  add(checks, 'duration', `Длительность ${profile.minSec}–${profile.maxSec} с`, durOk ? 'ok' : 'fail', Number.isFinite(duration) ? `${duration.toFixed(2)} с` : 'не определено')
  loudnessChecks(checks, loudness, profile)
  return {
    profile: { id: profile.id, label: profile.label },
    checks,
    summary: {
      ok: checks.filter((c) => c.status === 'ok').length,
      warn: checks.filter((c) => c.status === 'warn').length,
      fail: checks.filter((c) => c.status === 'fail').length,
      passed: checks.every((c) => c.status !== 'fail'),
    },
    info: {
      duration: Number.isFinite(duration) ? duration : null,
      width: video?.width ?? null,
      height: video?.height ?? null,
      fps: parseRatio(video?.avg_frame_rate) ?? parseRatio(video?.r_frame_rate),
      video: video ? `${video.codec_name} ${video.profile || ''}`.trim() : null,
      pixFmt: video?.pix_fmt ?? null,
      color: video ? `${video.color_range || '—'} / ${video.color_space || '—'}` : null,
      audio: audio ? `${audio.codec_name} ${audio.sample_rate} Гц, ${audio.channels} кан.` : null,
      bitrate: Number(probe.format?.bit_rate) || null,
      sizeBytes: Number(probe.format?.size) || null,
    },
    loudness: loudness || null,
    atoms,
  }
}

export function makeContactSheets(ffmpeg, filePath, cacheRoot, rel) {
  const hash = createHash('sha1').update(rel).digest('hex').slice(0, 12)
  const dir = join(cacheRoot, hash)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const pattern = join(dir, 'sheet-%03d.jpg')
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', filePath, '-vf', 'fps=2,scale=480:-2,tile=6x5', '-q:v', '3', pattern], {
    encoding: 'utf8',
    timeout: SHEET_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
  })
  if (r.error || r.status !== 0) {
    return { dir: hash, files: [], error: String(r.stderr || r.error?.message || 'ffmpeg не собрал контактный лист').trim().slice(0, 200) }
  }
  const files = readdirSync(dir).filter((name) => /^sheet-\d+\.jpg$/.test(name)).sort()
  return { dir: hash, files, error: null }
}

export function runVideoQa(filePath, rel, cacheRoot, profileInput = 'reel') {
  if (!existsSync(filePath)) throw new ValidationError('файл не найден')
  if (!VIDEO_EXT_RE.test(rel)) throw new ValidationError('поддерживаются mp4, mov, mkv, webm')
  const ffmpeg = findFfmpeg()
  const ffprobe = findFfprobe()
  const probe = probeMedia(ffprobe, filePath)
  const loudness = measureLoudness(ffmpeg, filePath)
  const atoms = inspectAtoms(filePath)
  const evaluated = evaluateVideo(probe, loudness, atoms, profileInput)
  const sheets = makeContactSheets(ffmpeg, filePath, cacheRoot, rel)
  return { rel, sizeBytes: statSync(filePath).size, mtime: statSync(filePath).mtime.toISOString(), ...evaluated, sheets }
}

export function listVideoFiles(root, limit = 80) {
  const found = []
  const walk = (dir, depth) => {
    if (depth > 5) return
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const abs = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name) || /^frames_/i.test(entry.name)) continue
        walk(abs, depth + 1)
      } else if (entry.isFile() && VIDEO_EXT_RE.test(entry.name)) {
        try {
          const st = statSync(abs)
          found.push({ rel: toPosixRel(root, abs), sizeBytes: st.size, mtime: st.mtime.toISOString() })
        } catch { /* файл мог исчезнуть между чтением папки и stat */ }
      }
    }
  }
  walk(root, 0)
  found.sort((a, b) => b.mtime.localeCompare(a.mtime))
  return found.slice(0, limit)
}
