import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateShots, summarize, readShotlist, saveShotlist, normalizeTargetDuration } from '../lib/shotlist.mjs'
import { resolveInside, ValidationError } from '../lib/paths.mjs'

test('validateShots: принимает нормальные кадры и считает сумму', () => {
  const shots = validateShots([
    { id: ' 1 ', title: 'Первый', idea: 'олень сбоку щиплет траву', duration: 2.345, prompt: 'текст', status: 'идея', tool: 'blender' },
    { id: '2', title: 'Второй', duration: 3.1, refs: ['a.png'] },
  ])
  assert.equal(shots[0].id, '1')
  assert.equal(shots[0].idea, 'олень сбоку щиплет траву')
  assert.equal(shots[0].duration, 2.35)
  const summary = summarize({ shots })
  assert.equal(summary.count, 2)
  assert.equal(summary.totalDuration, 5.45)
  assert.equal(summary.inTier, false)
  assert.deepEqual(summary.byStatus, { 'идея': 1, 'без статуса': 1 })
})

test('validateShots: отказные случаи', () => {
  assert.throws(() => validateShots('нет'), /массив/)
  assert.throws(() => validateShots([{ id: '1', title: 'x', duration: 0 }]), /duration/)
  assert.throws(() => validateShots([{ id: '1', title: 'x', duration: 2 }, { id: '1', title: 'y', duration: 2 }]), /повторяется/)
  assert.throws(() => validateShots([{ id: '1', title: '', duration: 2 }]), /title/)
  assert.throws(() => validateShots([{ id: '1', title: 'x', duration: 2, hack: 1 }]), /неизвестное поле/)
  assert.throws(() => validateShots([{ id: '1', title: 'x', duration: 2, photos: ['../секрет.png'] }]), /путь фото/)
  assert.throws(() => validateShots([{ id: '1', title: 'x', duration: 2, files: ['../звук.wav'] }]), /путь файла/)
  const withPhotos = validateShots([{ id: '1', title: 'x', duration: 2, photos: ['референсы/1/товар.png'], files: ['референсы/1/звук.wav'] }])
  assert.deepEqual(withPhotos[0].photos, ['референсы/1/товар.png'])
  assert.deepEqual(withPhotos[0].files, ['референсы/1/звук.wav'])
})

test('readShotlist и saveShotlist: бэкап, сохранение и защита от порчи', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-shotlist-'))
  try {
    const file = join(dir, 'шотлист.json')
    const original = { project: 'Тест', shots: [{ id: '1', title: 'Кадр', duration: 2, status: 'идея' }] }
    writeFileSync(file, JSON.stringify(original, null, 2), 'utf8')
    assert.equal(readShotlist(dir).summary.totalDuration, 2)
    const saved = saveShotlist(dir, 'шотлист.json', [{ ...original.shots[0], duration: 2.5 }])
    assert.equal(saved.summary.totalDuration, 2.5)
    assert.equal(readShotlist(dir).summary.totalDuration, 2.5)
    assert.ok(existsSync(file + '.bak'))
    assert.deepEqual(JSON.parse(readFileSync(file + '.bak', 'utf8')), original)

    const beforeBad = readFileSync(file, 'utf8')
    assert.throws(() => saveShotlist(dir, 'шотлист.json', [{ id: '1', title: 'x', duration: -1 }]), ValidationError)
    assert.equal(readFileSync(file, 'utf8'), beforeBad)
    assert.throws(() => saveShotlist(dir, 'чужой.json', []), /имя файла/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('normalizeTargetDuration и сохранение цели в шот-лист', () => {
  assert.equal(normalizeTargetDuration(null), null)
  assert.equal(normalizeTargetDuration('53.1'), 53.1)
  assert.throws(() => normalizeTargetDuration(0), /цель/)
  assert.throws(() => normalizeTargetDuration(9999), /цель/)
  const dir = mkdtempSync(join(tmpdir(), 'studio-target-'))
  try {
    const file = join(dir, 'шотлист.json')
    writeFileSync(file, JSON.stringify({ project: 'Тест', shots: [{ id: '1', title: 'Кадр', duration: 2 }] }), 'utf8')
    const saved = saveShotlist(dir, 'шотлист.json', { shots: [{ id: '1', title: 'Кадр', duration: 2.1 }], targetDuration: '20' })
    assert.equal(saved.targetDuration, 20)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).targetDuration, 20)
    const cleared = saveShotlist(dir, 'шотлист.json', { shots: [{ id: '1', title: 'Кадр', duration: 2.1 }], targetDuration: null })
    assert.equal(cleared.targetDuration, null)
    assert.equal('targetDuration' in JSON.parse(readFileSync(file, 'utf8')), false)
    const renamed = saveShotlist(dir, 'шотлист.json', { shots: [{ id: '1', title: 'Кадр', duration: 2.1 }], project: '  Новое имя  ', kind: 'order' })
    assert.equal(renamed.project, 'Новое имя')
    assert.equal(renamed.kind, 'order')
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).project, 'Новое имя')
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).kind, 'order')
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: [], kind: 'чужое' }), /тип проекта/)
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: [], project: '   ' }), /название проекта/)
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: [], project: 'x'.repeat(200) }), /название проекта/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('resolveInside: не выпускает за пределы папки', () => {
  const root = 'D:/tmp/root'
  assert.equal(resolveInside(root, 'Е36 серпантин/шотлист.json'), 'D:\\tmp\\root\\Е36 серпантин\\шотлист.json')
  assert.throws(() => resolveInside(root, '../секрет.txt'), /сегмент|за пределы/)
  assert.throws(() => resolveInside(root, 'C:/Windows/win.ini'), /относительно/)
  assert.throws(() => resolveInside(root, ''), /пустая/)
  assert.throws(() => resolveInside(root, 'папка/a:b'), /сегмент/)
})
