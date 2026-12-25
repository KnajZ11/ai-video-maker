import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConflictError } from '../lib/paths.mjs'
import { fileRevision } from '../lib/revision.mjs'
import { readActivity, appendActivity, diffSnapshots, summarizeDiff } from '../lib/activity.mjs'
import { applyProjectPatch, revisionPayload } from '../lib/agent-edit.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-edit-'))
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  const data = {
    project: 'Тест', kind: 'project', stylePreset: 'photo', targetDuration: 20,
    shots: [
      { id: '1', title: 'Хук', duration: 2.5, status: 'идея', idea: 'Машина у поворота' },
      { id: '2', title: 'Финал', duration: 3, status: 'идея', idea: 'Дорога вдаль' },
    ],
  }
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(data, null, 2) + '\n', 'utf8')
  return { root, dir }
}

test('fileRevision: короткая ревизия меняется после правки файла', () => {
  const { root, dir } = makeProject()
  try {
    const first = fileRevision(dir, 'шотлист.json')
    assert.match(first.revision, /^[0-9a-f]{16}$/)
    assert.ok(first.updatedAt)
    const patched = applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { title: 'Новый хук' } }] })
    assert.notEqual(patched.revision, first.revision)
    assert.equal(revisionPayload(root, 'Проект').revision, patched.revision)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('applyProjectPatch: точечно правит кадр, добавляет и удаляет, пишет журнал и .bak', () => {
  const { root, dir } = makeProject()
  try {
    const head = fileRevision(dir, 'шотлист.json')
    const result = applyProjectPatch(root, 'Проект', {
      expectedRevision: head.revision,
      shotEdits: [
        { id: '1', set: { shotType: 'crane', idea: 'Новая мысль', duration: 3.1, endsOn: 'Машина скрывается за лесом' } },
        { id: '2', set: { shotType: null, status: 'готов' } },
      ],
      addShots: [{ id: '3', title: 'Вставка', duration: 1.5, status: 'идея' }],
      removeShotIds: [],
      settings: { targetDuration: 30 },
    }, 'agent')
    assert.equal(result.ok, true)
    assert.match(result.revision, /^[0-9a-f]{16}$/)
    assert.match(result.text, /#1 \(длительность, описание, ракурс, финальный кадр\)/)
    assert.match(result.text, /#2 \(статус\)/)
    assert.match(result.text, /добавлены кадры: #3/)
    assert.match(result.text, /цель по времени/)
    const saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].shotType, 'crane')
    assert.equal(saved.shots[0].idea, 'Новая мысль')
    assert.equal(saved.shots[0].endsOn, 'Машина скрывается за лесом')
    assert.equal(saved.shots[1].shotType, undefined)
    assert.equal(saved.shots.length, 3)
    assert.equal(saved.targetDuration, 30)
    assert.ok(existsSync(join(dir, 'шотлист.json.bak')))
    const events = readActivity(dir)
    assert.equal(events.length, 1)
    assert.equal(events[0].actor, 'agent')
    assert.equal(events[0].action, 'agent-edit')
    assert.match(events[0].summary, /#1/)
    assert.equal(readActivity(dir)[0].revision, result.revision)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('applyProjectPatch: конфликт ревизии, запрет полей и несуществующий кадр', () => {
  const { root, dir } = makeProject()
  try {
    const head = fileRevision(dir, 'шотлист.json')
    assert.throws(
      () => applyProjectPatch(root, 'Проект', { expectedRevision: 'deadbeefdeadbeef', shotEdits: [{ id: '1', set: { title: 'x' } }] }),
      (error) => error instanceof ConflictError && error.data?.code === 'conflict' && error.data?.revision === head.revision,
    )
    assert.throws(() => applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { hack: 1 } }] }), /нельзя править/)
    assert.throws(() => applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '99', set: { title: 'x' } }] }), /не найден/)
    assert.throws(() => applyProjectPatch(root, 'Проект', { removeShotIds: ['99'] }), /не найден/)
    assert.throws(() => applyProjectPatch(root, 'Проект', { addShots: [{ id: '1', title: 'дубль', duration: 2 }] }), /уже есть/)
    assert.throws(() => applyProjectPatch(root, 'Проект', { settings: { hack: true } }), /нельзя править/)
    assert.equal(readFileSync(join(dir, 'шотлист.json'), 'utf8').includes('Новая мысль'), false)
    assert.equal(readActivity(dir).length, 0)
    assert.throws(() => applyProjectPatch(root, 'Нет папки', {}), /не найдена/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('diffSnapshots и appendActivity: добавления, удаления, настройки и лимит журнала', () => {
  const before = { project: 'A', kind: 'project', targetDuration: 20, shots: [{ id: '1', title: 'a' }, { id: '2', title: 'b' }] }
  const after = { project: 'B', kind: 'order', targetDuration: 30, shots: [{ id: '1', title: 'a2', status: 'идея' }, { id: '3', title: 'c' }] }
  const diff = diffSnapshots(before, after)
  assert.deepEqual(diff.added, ['3'])
  assert.deepEqual(diff.removed, ['2'])
  assert.deepEqual(diff.changed, [{ id: '1', fields: ['название', 'статус'] }])
  assert.deepEqual(diff.settings, ['название проекта', 'тип', 'цель по времени'])
  assert.match(summarizeDiff(diff), /удалены: #2/)
  const { root, dir } = makeProject()
  try {
    appendActivity(dir, { actor: 'owner', action: 'save', summary: 'первая' })
    appendActivity(dir, { actor: 'agent', action: 'agent-edit', summary: 'вторая' })
    assert.deepEqual(readActivity(dir).map((e) => e.summary), ['вторая', 'первая'])
    appendActivity(dir, { actor: 'unknown', action: 'x', summary: 'третья' })
    assert.equal(readActivity(dir)[0].actor, 'owner')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
