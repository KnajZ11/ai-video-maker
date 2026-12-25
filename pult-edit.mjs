#!/usr/bin/env node
// Правка проекта агентом через API AI Video Maker: точечный PATCH с проверкой ревизии.
// Пример: node pult-edit.mjs patch "Заказы/2026-12-24-01" patch.json
// patch.json: { "shotEdits": [{ "id": "1", "set": { "shotType": "orbit" } }], "settings": { "targetDuration": 30 } }

import { readFileSync } from 'node:fs'

const BASE = process.env.PULT_URL || 'http://127.0.0.1:4318'
const [command, rel, file] = process.argv.slice(2)

async function request(path, options = {}) {
  const res = await fetch(BASE + path, options)
  let data = null
  try { data = await res.json() } catch { data = null }
  if (!res.ok) {
    const error = new Error(data?.error || `Ошибка ${res.status}`)
    error.status = res.status
    error.data = data
    throw error
  }
  return data
}

if (command !== 'patch' || !rel || !file) {
  console.log('Использование: node pult-edit.mjs patch "<проект>" <patch.json|->')
  console.log('AI Video Maker должен быть запущен (http://127.0.0.1:4318). Патч: shotEdits [{id,set:{...}}], addShots, removeShotIds, settings {project, kind, stylePreset, targetDuration}, expectedRevision.')
  process.exit(1)
}

try {
  const patch = JSON.parse(file === '-' ? readFileSync(0, 'utf8') : readFileSync(file, 'utf8'))
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('патч должен быть JSON-объектом')
  if (!patch.expectedRevision) {
    const head = await request('/api/revision?rel=' + encodeURIComponent(rel))
    patch.expectedRevision = head.revision
  }
  const result = await request('/api/project?rel=' + encodeURIComponent(rel), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Actor': 'agent' },
    body: JSON.stringify(patch),
  })
  console.log(`OK ${rel} · ревизия ${result.revision} · ${result.text}`)
} catch (error) {
  console.error(`Ошибка${error.status ? ' ' + error.status : ''}: ${error.message}`)
  process.exit(1)
}
