// Фото к описанию кадра: проверка типа по сигнатуре и сохранение в <проект>\референсы\<id>\.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { ValidationError } from './paths.mjs'

export const PHOTO_MAX_BYTES = 8 * 1024 * 1024
export const FILE_MAX_BYTES = 25 * 1024 * 1024
export const MAX_PHOTOS_PER_SHOT = 30
const ALLOWED_FILE_EXT = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'mp4', 'mov', 'webm', 'mkv', 'pdf', 'txt', 'doc', 'docx'])

const SIGNATURES = [
  { ext: 'png', mime: 'image/png', check: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: 'jpg', mime: 'image/jpeg', check: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'gif', mime: 'image/gif', check: (b) => b.length >= 6 && b.subarray(0, 6).toString('latin1').match(/^GIF8[79]a$/) !== null },
  { ext: 'webp', mime: 'image/webp', check: (b) => b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
]

export function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null
  const found = SIGNATURES.find((item) => item.check(buffer))
  return found ? { ext: found.ext, mime: found.mime } : null
}

export function safeSegment(value) {
  const clean = String(value ?? '').trim().replace(/[^A-Za-zА-Яа-яЁё0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
  return clean || 'shot'
}

export function safeBaseName(originalName) {
  const raw = basename(String(originalName ?? '').replace(/\\/g, '/'))
  const noExt = raw.replace(/\.[A-Za-z0-9]{1,8}$/, '')
  const clean = noExt.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').replace(/^\.+|\.+$/g, '').trim().slice(0, 40)
  return clean || 'фото'
}

export function savePhoto(projectAbs, shotId, originalName, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new ValidationError('пустой файл')
  if (buffer.length > PHOTO_MAX_BYTES) throw new ValidationError('фото больше 8 МБ — уменьши размер')
  const kind = sniffImage(buffer)
  if (!kind) throw new ValidationError('можно прикрепить только PNG, JPG, WEBP или GIF')
  const folder = safeSegment(shotId)
  const dir = join(projectAbs, 'референсы', folder)
  mkdirSync(dir, { recursive: true })
  const base = safeBaseName(originalName)
  for (let n = 1; n < 1000; n += 1) {
    const filename = n === 1 ? `${base}.${kind.ext}` : `${base}-${n}.${kind.ext}`
    const abs = join(dir, filename)
    if (existsSync(abs)) continue
    try {
      writeFileSync(abs, buffer, { flag: 'wx' })
      return `референсы/${folder}/${filename}`
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new ValidationError('слишком много фото с одинаковым именем — переименуй фото')
}

function allowedFileExt(originalName) {
  const match = String(originalName ?? '').match(/\.([A-Za-z0-9]{1,8})$/)
  const ext = match ? match[1].toLowerCase() : ''
  return ALLOWED_FILE_EXT.has(ext) ? ext : null
}

export function saveAttachment(projectAbs, shotId, originalName, buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new ValidationError('пустой файл')
  if (buffer.length > FILE_MAX_BYTES) throw new ValidationError('файл больше 25 МБ — уменьши или обрежь')
  const ext = allowedFileExt(originalName)
  if (!ext) throw new ValidationError('можно прикрепить аудио (mp3, wav, ogg, m4a, aac, flac, opus), видео (mp4, mov, webm, mkv) или документ (pdf, txt, docx, doc)')
  const folder = safeSegment(shotId)
  const dir = join(projectAbs, 'референсы', folder)
  mkdirSync(dir, { recursive: true })
  const base = safeBaseName(originalName)
  for (let n = 1; n < 1000; n += 1) {
    const filename = n === 1 ? `${base}.${ext}` : `${base}-${n}.${ext}`
    const abs = join(dir, filename)
    if (existsSync(abs)) continue
    try {
      writeFileSync(abs, buffer, { flag: 'wx' })
      return `референсы/${folder}/${filename}`
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
  }
  throw new ValidationError('слишком много файлов с одинаковым именем — переименуй файл')
}
