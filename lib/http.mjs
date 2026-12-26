// HTTP-помощники локального API: JSON, чтение тела запроса, актор из заголовка.

import { ValidationError } from './paths.mjs'
import { normalizeActor } from './activity.mjs'

const MAX_BODY_BYTES = 1024 * 1024

export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

export function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(text)
}

export function readJson(req) {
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

export function readBuffer(req, maxBytes, tooBigMessage) {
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

export function actorOf(req, fallback = 'owner', body = null) {
  return normalizeActor(req.headers['x-studio-actor'] || body?.actor, fallback)
}
