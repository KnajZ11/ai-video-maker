import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createReferenceRequest } from '../lib/reference-request.mjs'
import { listProjectTasks } from '../lib/tasks.mjs'

function makeProject(shots = [{ id: '1', title: 'Хук', duration: 2, status: 'идея', idea: 'Кот выходит из-за угла' }]) {
  const root = mkdtempSync(join(tmpdir(), 'studio-ref-'))
  const dir = join(root, 'Заказы', 'ref-check')
  mkdirSync(join(dir, 'референсы'), { recursive: true })
  writeFileSync(join(dir, 'референсы', 'пример.mp4'), Buffer.alloc(2048, 1))
  writeFileSync(join(dir, 'заметка.txt'), 'x', 'utf8')
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify({ project: 'Реф-тест', kind: 'order', shots }, null, 2) + '\n', 'utf8')
  return { root, dir, rel: 'Заказы/ref-check' }
}

test('reference-request: пишет заявку с референсом, пожеланиями и кадрами, не меняя шот-лист', () => {
  const { root, dir, rel } = makeProject()
  try {
    const shotlistPath = join(dir, 'шотлист.json')
    const before = readFileSync(shotlistPath, 'utf8')
    const result = createReferenceRequest(root, rel, { ref: 'референсы\\пример.mp4', note: 'ритм и свет' })
    assert.equal(result.ok, true)
    assert.equal(result.title, 'Разбор референса')
    assert.equal(result.ref, 'референсы/пример.mp4')
    assert.match(result.file, /^задания\/\d{4}-\d{2}-\d{2}-\d{6} — Разбор референса\.md$/)
    assert.ok(existsSync(join(dir, result.file)))
    const text = readFileSync(join(dir, result.file), 'utf8')
    assert.match(text, /^# Заявка агенту — Разбор референса/m)
    assert.match(text, /\*\*Проект:\*\* Реф-тест/)
    assert.match(text, /\*\*Референс:\*\* референсы\/пример\.mp4/)
    assert.match(text, /## Пожелания владельца\n\nритм и свет/)
    assert.match(text, /t0–t1 \| длина \| план\/ракурс/)
    assert.match(text, /Шот-лист и статусы без «ок» владельца не менять/)
    assert.match(text, /Платные генерации и установки не запускать/)
    assert.match(text, /`референсы\/пример\.mp4` — пример\.mp4/)
    assert.match(text, /— Хук · 2 с · идея — Кот выходит из-за угла/)
    assert.equal(readFileSync(shotlistPath, 'utf8'), before)
    assert.equal(listProjectTasks(root, rel)[0].title, 'Разбор референса')

    const link = createReferenceRequest(root, rel, { ref: 'https://www.instagram.com/reel/abc/' })
    assert.equal(link.ref, 'https://www.instagram.com/reel/abc/')
    assert.match(link.file, /Разбор референса(?: \(2\))?\.md$/)
    assert.match(link.taskText, /## Пожелания владельца\n\n— не заполнено —/)

    writeFileSync(shotlistPath, JSON.stringify({ project: 'Пусто', shots: [] }, null, 2), 'utf8')
    const empty = createReferenceRequest(root, rel, {})
    assert.match(empty.taskText, /— не указан: возьми видео из папки проекта или уточни у владельца —/)
    assert.match(empty.taskText, /— кадров пока нет —/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('reference-request: отклоняет плохие данные и не создаёт файл', () => {
  const { root, dir, rel } = makeProject()
  try {
    assert.throws(() => createReferenceRequest(root, rel, { note: 'x'.repeat(1501) }), /пожелания к разбору/)
    assert.throws(() => createReferenceRequest(root, rel, { ref: 'x'.repeat(301) }), /до 300 символов/)
    assert.throws(() => createReferenceRequest(root, rel, { ref: 'референсы/\n.mp4' }), /управляющие символы/)
    assert.throws(() => createReferenceRequest(root, rel, { ref: '../чужое.mp4' }), /не должен выходить/)
    assert.throws(() => createReferenceRequest(root, rel, { ref: 'референсы/нет.mp4' }), /файл не найден/)
    assert.throws(() => createReferenceRequest(root, rel, { ref: 'заметка.txt' }), /нужен видеофайл/)
    assert.throws(() => createReferenceRequest(root, 'Нет папки', {}), /папка проекта не найдена/)
    assert.equal(existsSync(join(dir, 'задания')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
