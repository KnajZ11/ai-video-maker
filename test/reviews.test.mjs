import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readReviews, addReview, updateReview, removeReview } from '../lib/reviews.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-reviews-'))
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify({
    project: 'Тест', shots: [{ id: '1', title: 'Хук', duration: 2 }, { id: '2', title: 'Финал', duration: 3 }],
  }), 'utf8')
  return { root, dir }
}

test('reviews: добавление, закрытие и удаление заметок по кадру', () => {
  const { root, dir } = makeProject()
  try {
    assert.deepEqual(readReviews(dir), [])
    const first = addReview(root, 'Проект', { shotId: '1', text: '  Логотип не перекрывать рукой  ' }, 'owner')
    assert.equal(first.note.text, 'Логотип не перекрывать рукой')
    assert.equal(first.note.resolved, false)
    assert.equal(first.note.actor, 'owner')
    const second = addReview(root, 'Проект', { shotId: '2', text: 'Свет теплее' }, 'agent')
    assert.equal(second.notes.length, 2)
    assert.equal(second.note.actor, 'agent')
    const closed = updateReview(root, 'Проект', { id: first.note.id, resolved: true })
    assert.equal(closed.note.resolved, true)
    assert.ok(closed.note.resolvedAt)
    assert.equal(JSON.parse(readFileSync(join(dir, 'ревью.json'), 'utf8')).notes.length, 2)
    const removed = removeReview(root, 'Проект', second.note.id)
    assert.equal(removed.notes.length, 1)
    assert.equal(removed.notes[0].id, first.note.id)
    assert.deepEqual(readReviews(dir).map((note) => note.text), ['Логотип не перекрывать рукой'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reviews: отказы на пустой текст, чужой кадр и неизвестные id', () => {
  const { root, dir } = makeProject()
  try {
    assert.throws(() => addReview(root, 'Проект', { shotId: '1', text: '   ' }), /пустая заметка/)
    assert.throws(() => addReview(root, 'Проект', { shotId: '1', text: 'x'.repeat(1001) }), /длиннее 1000/)
    assert.throws(() => addReview(root, 'Проект', { shotId: '99', text: 'x' }), /кадр #99 не найден/)
    assert.throws(() => addReview(root, 'Проект', { shotId: '', text: 'x' }), /не указан кадр/)
    assert.throws(() => updateReview(root, 'Проект', { id: 'нет', resolved: true }), /заметка не найдена/)
    assert.throws(() => updateReview(root, 'Проект', { id: 'x', resolved: 'yes' }), /resolved/)
    assert.throws(() => removeReview(root, 'Проект', 'нет'), /заметка не найдена/)
    assert.throws(() => addReview(root, 'Нет папки', { shotId: '1', text: 'x' }), /папка проекта не найдена/)
    writeFileSync(join(dir, 'ревью.json'), '{ сломано', 'utf8')
    assert.deepEqual(readReviews(dir), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
