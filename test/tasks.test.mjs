import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listProjectTasks, readProjectTask, taskTitle } from '../lib/tasks.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-tasks-'))
  const dir = join(root, 'Проект')
  mkdirSync(join(dir, 'задания'), { recursive: true })
  writeFileSync(join(dir, 'задания', '2026-12-26-101500 — Черновик.md'), '# Черновик\nтекст 1', 'utf8')
  writeFileSync(join(dir, 'задания', '2026-12-26-120000 — По услуге (2).md'), '# Задание\nтекст 2', 'utf8')
  writeFileSync(join(dir, 'задания', '2026-12-26-090000 — Доработка описаний.md'), '# Доработка\nтекст 3', 'utf8')
  writeFileSync(join(dir, 'задания', 'заметка.txt'), 'не задание', 'utf8')
  mkdirSync(join(dir, 'задания', 'вложенная'))
  writeFileSync(join(dir, 'задания', 'вложенная', '2026-12-26-130000 — Секрет.md'), 'вложенное не показываем', 'utf8')
  return { root, dir }
}

test('tasks: список заданий сортирует новые сверху и разбирает названия', () => {
  const { root } = makeProject()
  try {
    assert.equal(taskTitle('2026-12-26-101500 — Черновик.md'), 'Черновик')
    assert.equal(taskTitle('2026-12-26-120000 — По услуге (2).md'), 'По услуге')
    assert.equal(taskTitle('без-даты.md'), 'без-даты')
    const list = listProjectTasks(root, 'Проект')
    assert.equal(list.length, 3)
    assert.deepEqual(list.map((item) => item.title), ['По услуге', 'Черновик', 'Доработка описаний'])
    assert.equal(list[0].name, '2026-12-26-120000 — По услуге (2).md')
    assert.ok(list[0].at && list[0].bytes > 0)
    assert.equal(listProjectTasks(root, 'Проект', 2).length, 2)
    const empty = makeProject()
    try {
      rmSync(join(empty.dir, 'задания'), { recursive: true, force: true })
      assert.deepEqual(listProjectTasks(empty.root, 'Проект'), [])
    } finally {
      rmSync(empty.root, { recursive: true, force: true })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('tasks: чтение по имени и отказ на обход пути и не-md', () => {
  const { root } = makeProject()
  try {
    const result = readProjectTask(root, 'Проект', '2026-12-26-101500 — Черновик.md')
    assert.equal(result.title, 'Черновик')
    assert.match(result.text, /текст 1/)
    for (const bad of ['../чтение.md', '..\\чтение.md', 'C:\\Windows\\win.ini', 'заметка.txt', 'вложенная/2026-12-26-130000 — Секрет.md', '', 'x'.repeat(250) + '.md']) {
      assert.throws(() => readProjectTask(root, 'Проект', bad), /недопустимое имя/)
    }
    assert.throws(() => readProjectTask(root, 'Проект', 'нет-файла.md'), /не найден/)
    assert.throws(() => readProjectTask(root, 'Нет проекта', 'файл.md'), /папка проекта не найдена/)
    assert.throws(() => listProjectTasks(root, 'Нет проекта'), /папка проекта не найдена/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
