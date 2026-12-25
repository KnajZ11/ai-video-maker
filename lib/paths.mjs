// Границы рабочей папки: любой путь из запроса обязан остаться внутри «ИИ -контент».

import { resolve, sep, relative, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'

const STUDIO_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)), '..')
export const ROOT = resolve(STUDIO_DIR, '..', '..')
export const STUDIO = STUDIO_DIR

export class ValidationError extends Error {}

export class ConflictError extends Error {
  constructor(message, data = {}) {
    super(message)
    this.name = 'ConflictError'
    this.data = data
  }
}

export function resolveInside(root, rel, label = 'путь') {
  if (typeof rel !== 'string' || !rel.trim()) {
    throw new ValidationError(`${label}: пустая строка`)
  }
  const normalized = rel.trim().replace(/\\/g, '/')
  if (normalized.includes('\0') || isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized)) {
    throw new ValidationError(`${label}: нужен путь относительно «ИИ -контент»`)
  }
  const segments = normalized.split('/')
  if (segments.some((part) => part === '' || part === '.' || part === '..' || part.includes(':'))) {
    throw new ValidationError(`${label}: недопустимый сегмент пути`)
  }
  const base = resolve(root)
  const abs = resolve(base, ...segments)
  if (abs !== base && !abs.startsWith(base + sep)) {
    throw new ValidationError(`${label}: выход за пределы «ИИ -контент» запрещён`)
  }
  return abs
}

export function toPosixRel(root, abs) {
  return relative(root, abs).split(sep).join('/')
}
