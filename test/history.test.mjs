import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConflictError, ValidationError } from '../lib/paths.mjs'
import { readActivity } from '../lib/activity.mjs'
import { applyProjectPatch } from '../lib/agent-edit.mjs'
import { addSnapshot, listSnapshots, UNDO_DIR, REDO_DIR } from '../lib/history.mjs'
import { undoProject, redoProject } from '../lib/undo.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-history-'))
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
  return { root, dir, initial: JSON.stringify(data, null, 2) + '\n' }
}

test('history: откат и повтор проходят по цепочке версий и пишут журнал', () => {
  const { root, dir } = makeProject()
  try {
    const first = applyProjectPatch(root, 'Проект', {
      shotEdits: [{ id: '1', set: { title: 'Новый хук' } }],
      settings: { targetDuration: 30 },
    })
    const second = applyProjectPatch(root, 'Проект', {
      shotEdits: [{ id: '1', set: { idea: 'Другая мысль', endsOn: 'Машина уходит' } }],
    })
    assert.equal(listSnapshots(dir, UNDO_DIR).length, 2)
    assert.equal(readActivity(dir)[0].action, 'agent-edit')

    const undo1 = undoProject(root, 'Проект', { expectedRevision: second.revision }, 'agent')
    assert.equal(undo1.action, 'undo')
    assert.match(undo1.text, /описание/)
    let saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].title, 'Новый хук')
    assert.equal(saved.shots[0].idea, 'Машина у поворота')
    assert.equal(saved.shots[0].endsOn, undefined)
    assert.equal(saved.targetDuration, 30)
    assert.equal(readActivity(dir)[0].action, 'undo')
    assert.match(readActivity(dir)[0].summary, /^откат:/)

    const undo2 = undoProject(root, 'Проект', { expectedRevision: undo1.revision }, 'agent')
    assert.match(undo2.text, /название/)
    saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].title, 'Хук')
    assert.equal(saved.targetDuration, 20)
    assert.equal(listSnapshots(dir, UNDO_DIR).length, 0)
    assert.equal(listSnapshots(dir, REDO_DIR).length, 2)

    const redo1 = redoProject(root, 'Проект', { expectedRevision: undo2.revision }, 'agent')
    assert.equal(redo1.action, 'redo')
    saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].title, 'Новый хук')
    assert.equal(saved.targetDuration, 30)
    assert.equal(readActivity(dir)[0].action, 'redo')

    const redo2 = redoProject(root, 'Проект', { expectedRevision: redo1.revision }, 'agent')
    saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].idea, 'Другая мысль')
    assert.equal(saved.shots[0].endsOn, 'Машина уходит')
    assert.equal(listSnapshots(dir, REDO_DIR).length, 0)
    assert.equal(listSnapshots(dir, UNDO_DIR).length, 2)
    assert.match(first.revision, /^[0-9a-f]{16}$/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('history: пустые стеки и конфликт ревизии не трогают файл', () => {
  const { root, dir, initial } = makeProject()
  try {
    assert.throws(() => undoProject(root, 'Проект'), (error) => error instanceof ValidationError && /истори[яю] пуст/i.test(error.message))
    assert.throws(() => redoProject(root, 'Проект'), /повторять нечего/)
    applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { title: 'Правка' } }] })
    const current = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(current.shots[0].title, 'Правка')
    assert.throws(
      () => undoProject(root, 'Проект', { expectedRevision: 'deadbeefdeadbeef' }),
      (error) => error instanceof ConflictError && error.data?.code === 'conflict',
    )
    assert.equal(JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8')).shots[0].title, 'Правка')
    assert.equal(listSnapshots(dir, UNDO_DIR).length, 1)
    assert.notEqual(initial, readFileSync(join(dir, 'шотлист.json'), 'utf8'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('history: новая правка после отката очищает повтор', () => {
  const { root, dir } = makeProject()
  try {
    applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { title: 'Первая' } }] })
    const branchBase = applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { title: 'Вторая' } }] })
    undoProject(root, 'Проект', { expectedRevision: branchBase.revision })
    assert.equal(listSnapshots(dir, REDO_DIR).length, 1)
    applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { title: 'Ветка' } }] })
    assert.equal(listSnapshots(dir, REDO_DIR).length, 0)
    assert.throws(() => redoProject(root, 'Проект'), /повторять нечего/)
    assert.equal(JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8')).shots[0].title, 'Ветка')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('history: лимит снимков и загрузка из .bak', () => {
  const { root, dir } = makeProject()
  try {
    for (let index = 0; index < 5; index += 1) {
      addSnapshot(dir, UNDO_DIR, Buffer.from(`{"version":${index}}`), 3)
    }
    const snapshots = listSnapshots(dir, UNDO_DIR)
    assert.equal(snapshots.length, 3)
    assert.match(snapshots[0].name, /^\d{13}-[0-9a-f]{16}/)
    applyProjectPatch(root, 'Проект', { shotEdits: [{ id: '1', set: { title: 'Бэкап' } }] })
    undoProject(root, 'Проект')
    const saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].title, 'Хук')
    assert.ok(readFileSync(join(dir, 'шотлист.json.bak'), 'utf8').includes('Бэкап'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
