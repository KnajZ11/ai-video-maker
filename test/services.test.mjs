import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SERVICES, SERVICE_IDS, canonicalServiceId, getService, publicServices, serviceBudget, servicePlan } from '../lib/services.mjs'
import { saveShotlist } from '../lib/shotlist.mjs'
import { applyProjectPatch } from '../lib/agent-edit.mjs'
import { readActivity } from '../lib/activity.mjs'

function makeProject(service = null) {
  const root = mkdtempSync(join(tmpdir(), 'studio-services-'))
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  const data = {
    project: 'Тест', kind: 'order', stylePreset: 'photo', targetDuration: 20,
    ...(service ? { service } : {}),
    shots: [{ id: '1', title: 'Кадр', duration: 5, status: 'идея', idea: 'Кот у рации' }],
  }
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(data, null, 2) + '\n', 'utf8')
  return { root, dir }
}

test('services: каталог из прайса, коды и бюджеты генераций', () => {
  assert.deepEqual(SERVICE_IDS, ['ad', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6'])
  assert.equal(SERVICES.length, 7)
  for (const service of publicServices()) {
    assert.ok(service.label && service.summary && service.format && service.durationsText)
    assert.ok(Array.isArray(service.presets) && service.presets.length >= 2)
    assert.ok(Array.isArray(service.steps) && service.steps.length >= 3)
    assert.ok(Array.isArray(service.saving) && service.saving.length >= 2)
    assert.equal('price' in service, false)
  }
  assert.equal(canonicalServiceId('V2'), 'v2')
  assert.equal(canonicalServiceId(' ad '), 'ad')
  assert.equal(canonicalServiceId('v9'), null)
  assert.equal(getService('V3').label, 'ИИ-ведущий / говорящий аватар')
  assert.deepEqual(serviceBudget('ad', 20), { images: 2, clips: 2, upTo: 20 })
  assert.deepEqual(serviceBudget('ad', 30), { images: 4, clips: 4, upTo: 40 })
  assert.deepEqual(serviceBudget('ad', 60), { images: 6, clips: 6, upTo: 60 })
  assert.deepEqual(serviceBudget('ad', null), { images: 2, clips: 2, upTo: 20 })
  assert.deepEqual(serviceBudget('v1', 8), { images: 0, clips: 3, upTo: null })
  assert.deepEqual(serviceBudget('v2', 10), { images: 1, clips: 1, upTo: null })
  assert.deepEqual(serviceBudget('v3', 30), { images: 1, clips: 1, upTo: null })
  assert.deepEqual(serviceBudget('v4', 8), { images: 1, clips: 1, upTo: null })
  assert.deepEqual(serviceBudget('v5', 15), { images: 1, clips: 1, upTo: null })
  assert.deepEqual(serviceBudget('v6', 30), { images: 3, clips: 3, upTo: 40 })
  assert.equal(serviceBudget('нет', 20), null)
})

test('services: servicePlan считает план по кадрам, превышение и V1 без мастер-кадров', () => {
  const shots = [{ id: '1' }, { id: '2' }, { id: '3' }]
  const ad = servicePlan('ad', 20, shots)
  assert.equal(ad.budget.images, 2)
  assert.deepEqual(ad.planned, { images: 3, clips: 3 })
  assert.deepEqual(ad.over, { images: 1, clips: 1 })
  assert.equal(ad.within, false)
  assert.equal(servicePlan('ad', 20, shots.slice(0, 2)).within, true)

  const photos = servicePlan('v1', 8, shots)
  assert.deepEqual(photos.planned, { images: 0, clips: 3 })
  assert.equal(photos.within, true)
  assert.equal(servicePlan('v1', 8, shots.concat([{ id: '4' }])).over.clips, 1)

  const empty = servicePlan('v2', 10, [])
  assert.deepEqual(empty.planned, { images: 0, clips: 0 })
  assert.equal(empty.within, true)
  assert.equal(servicePlan('нет', 10, shots), null)
})

test('services: сохранение service в шот-лист, нормализация кода и очистка', () => {
  const { root, dir } = makeProject()
  try {
    const file = join(dir, 'шотлист.json')
    const data = JSON.parse(readFileSync(file, 'utf8'))
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: data.shots, service: 'v9' }), /услуга/)
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: data.shots, service: 42 }), /услуга/)
    const saved = saveShotlist(dir, 'шотлист.json', { shots: data.shots, service: 'V2' })
    assert.equal(saved.service, 'v2')
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).service, 'v2')
    const kept = saveShotlist(dir, 'шотлист.json', { shots: data.shots, project: 'Новое имя' })
    assert.equal(kept.service, 'v2')
    const cleared = saveShotlist(dir, 'шотлист.json', { shots: data.shots, service: null })
    assert.equal(cleared.service, null)
    assert.equal('service' in JSON.parse(readFileSync(file, 'utf8')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('services: PATCH агента меняет услугу и пишет её в журнал', () => {
  const { root, dir } = makeProject()
  try {
    const result = applyProjectPatch(root, 'Проект', { settings: { service: 'V6' } })
    assert.equal(JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8')).service, 'v6')
    assert.match(result.text, /настройки: услуга/)
    assert.equal(readActivity(dir)[0].action, 'agent-edit')
    assert.match(readActivity(dir)[0].summary, /услуга/)
    assert.throws(() => applyProjectPatch(root, 'Проект', { settings: { service: 'bad' } }), /услуга/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
