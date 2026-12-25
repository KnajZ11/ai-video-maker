import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDraftRequest } from '../lib/draft-request.mjs'

function makeProject(shots = [], title = 'Вторая серия кота') {
  const root = mkdtempSync(join(tmpdir(), 'studio-draft-'))
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  const data = { project: title, kind: 'order', stylePreset: 'cartoon3d', shots }
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(data, null, 2) + '\n', 'utf8')
  return { root, dir, data }
}

test('createDraftRequest: пишет заявку «Черновик» с пожеланиями и не меняет шот-лист', () => {
  const shots = [
    { id: '1', title: 'Хук', duration: 2.5, status: 'идея', idea: 'Кот с рацией на пит-уолле' },
  ]
  const { root, dir, data } = makeProject(shots)
  try {
    const before = readFileSync(join(dir, 'шотлист.json'), 'utf8')
    const result = createDraftRequest(root, 'Проект', { note: 'Кот на рации, юмор, по лору; придумать гэг' })
    assert.equal(result.ok, true)
    assert.equal(result.title, 'Черновик')
    assert.match(result.file, /^задания\/\d{4}-\d{2}-\d{2}-\d{6} — Черновик\.md$/)
    const text = readFileSync(join(dir, result.file), 'utf8')
    assert.match(text, /# Заявка агенту — Черновик/)
    assert.match(text, /\*\*Проект:\*\* Вторая серия кота/)
    assert.match(text, /Кот на рации, юмор, по лору; придумать гэг/)
    assert.match(text, /одна фраза за эпизод/)
    assert.match(text, /#1 — Хук · 2\.5 с · идея — Кот с рацией/)
    assert.equal(readFileSync(join(dir, 'шотлист.json'), 'utf8'), before)
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8')), data)
    const second = createDraftRequest(root, 'Проект', {})
    assert.match(second.file, /Черновик(?: \(2\))?\.md$/)
    assert.match(readFileSync(join(dir, second.file), 'utf8'), /— не заполнено —/)
    assert.match(readFileSync(join(dir, second.file), 'utf8'), /кадров сейчас/i)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createDraftRequest: пустой проект и отказы', () => {
  const { root, dir } = makeProject([])
  try {
    const result = createDraftRequest(root, 'Проект', {})
    const text = readFileSync(join(dir, result.file), 'utf8')
    assert.match(text, /\*\*Кадров сейчас:\*\* 0/)
    assert.match(text, /— кадров пока нет —/)
    assert.match(text, /Мультяшный 3D|3D-мультфильм/)
    assert.throws(() => createDraftRequest(root, 'Проект', { note: 'x'.repeat(1501) }), /до 1500/)
    assert.throws(() => createDraftRequest(root, 'Нет папки', {}), /не найдена/)
    assert.equal(existsSync(join(dir, 'шотлист.json.bak')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
