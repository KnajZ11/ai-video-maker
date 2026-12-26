import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readGenerations, addGeneration, removeGeneration, summarizeGenerations } from '../lib/generations.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-generations-'))
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify({ project: 'Тест', shots: [{ id: '1', title: 'Кадр', duration: 2 }] }), 'utf8')
  return { root, dir }
}

test('generations: запись, сводка по типам, токены и удаление', () => {
  const { root, dir } = makeProject()
  try {
    assert.deepEqual(readGenerations(dir).summary, { images: 0, videos: 0, audio: 0, other: 0, total: 0, tokens: 0 })
    const first = addGeneration(root, 'Проект', { shotId: '1', kind: 'image', model: 'Seedream', tokens: 120, note: 'мастер-кадр' })
    assert.equal(first.entry.kind, 'image')
    assert.equal(first.summary.images, 1)
    const second = addGeneration(root, 'Проект', { kind: 'video', model: 'Seedance', tokens: '80' })
    assert.equal(second.entry.shotId, null)
    assert.equal(second.summary.tokens, 200)
    assert.equal(second.summary.videos, 1)
    assert.equal(readGenerations(dir).entries.length, 2)
    assert.equal(JSON.parse(readFileSync(join(dir, 'журнал-генераций.json'), 'utf8')).entries[0].id, second.entry.id)
    const afterDelete = removeGeneration(root, 'Проект', first.entry.id)
    assert.equal(afterDelete.summary.images, 0)
    assert.equal(afterDelete.entries.length, 1)
    assert.deepEqual(summarizeGenerations([{ kind: 'audio' }, { kind: 'other', tokens: 5 }]), { images: 0, videos: 0, audio: 1, other: 1, total: 2, tokens: 5 })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('generations: отказы на плохие данные и отсутствие проекта', () => {
  const { root, dir } = makeProject()
  try {
    assert.throws(() => addGeneration(root, 'Проект', { kind: 'bad' }), /тип генерации/)
    assert.throws(() => addGeneration(root, 'Проект', { kind: 'image', tokens: -1 }), /токены/)
    assert.throws(() => addGeneration(root, 'Проект', { kind: 'image', tokens: 'abc' }), /токены/)
    assert.throws(() => addGeneration(root, 'Проект', { kind: 'image', model: 'x'.repeat(81) }), /модель/)
    assert.throws(() => addGeneration(root, 'Проект', { kind: 'image', note: 'x'.repeat(401) }), /заметка/)
    assert.throws(() => removeGeneration(root, 'Проект', 'нет-id'), /не найдена/)
    assert.throws(() => addGeneration(root, 'Нет папки', { kind: 'image' }), /папка проекта не найдена/)
    writeFileSync(join(dir, 'журнал-генераций.json'), '{ сломано', 'utf8')
    assert.deepEqual(readGenerations(dir).entries, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
