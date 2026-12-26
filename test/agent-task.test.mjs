import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAgentTask } from '../lib/agent-task.mjs'
import { saveShotlist } from '../lib/shotlist.mjs'
import { listProjects } from '../lib/orders.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-task-'))
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  const original = {
    project: 'Проект', kind: 'project', stylePreset: 'photo', targetDuration: 20,
    shots: [
      {
        id: '1', title: 'Хук', duration: 2.5, status: 'идея', block: 'часть 1', idea: 'Машина выезжает из-за поворота',
        promptFrame: 'Кадр-промпт 1', promptVideo: 'Видео-промпт 1',
        photos: ['референсы/1/товар.png'], files: ['референсы/1/звук.wav'],
      },
      {
        id: '2', title: 'Приборка', duration: 3, status: 'готов', block: 'часть 2', idea: 'Стрелки падают',
        promptFrame: 'Кадр-промпт 2', promptVideo: 'Видео-промпт 2',
      },
    ],
  }
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(original, null, 2), 'utf8')
  return { root, dir }
}

test('createAgentTask: пишет файл задания, промпты, фото/файлы и ставит всем кадрам «в работе»', () => {
  const { root, dir } = makeProject()
  try {
    const result = createAgentTask(root, 'Проект', { type: 'blender3d' })
    assert.equal(result.ok, true)
    assert.equal(result.status, 'в работе')
    assert.match(result.file, /^задания\/\d{4}-\d{2}-\d{2}-\d{6} — 3D в Blender\.md$/)
    const taskPath = join(dir, result.file)
    assert.ok(existsSync(taskPath))
    const text = readFileSync(taskPath, 'utf8')
    assert.match(text, /# Задание агенту — 3D в Blender/)
    assert.match(text, /\*\*Статус:\*\* в работе/)
    assert.match(text, /\*\*Кадров:\*\* 2 · общая длина 5\.5 с · цель 20 с/)
    assert.match(text, /### #1 — Хук · 2\.5 с · блок: часть 1/)
    assert.match(text, /Машина выезжает из-за поворота/)
    assert.match(text, /\*\*Промпт мастер-кадра:\*\* Кадр-промпт 1/)
    assert.match(text, /\*\*Промпт оживления:\*\* Видео-промпт 1/)
    assert.match(text, /референсы\/1\/товар\.png/)
    assert.match(text, /референсы\/1\/звук\.wav/)
    assert.match(text, /Все кадры шот-листа отмечены статусом «в работе»/)

    const saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.deepEqual(saved.shots.map((shot) => shot.status), ['в работе', 'в работе'])
    assert.equal(saved.agentTask.type, 'blender3d')
    assert.equal(saved.agentTask.title, '3D в Blender')
    assert.equal(saved.agentTask.status, 'в работе')
    assert.equal(saved.agentTask.file, result.file)
    assert.deepEqual(saved.agentTask.shots, ['1', '2'])
    assert.ok(existsSync(join(dir, 'шотлист.json.bak')))
    assert.equal(listProjects(root).projects[0].shotlist.agentTask.title, '3D в Blender')

    const second = createAgentTask(root, 'Проект', { type: 'master-frames' })
    assert.match(second.file, /Мастер-кадры(?: \(2\))?\.md$/)
    const text2 = readFileSync(join(dir, second.file), 'utf8')
    assert.match(text2, /# Задание агенту — Мастер-кадры/)
    assert.match(text2, /promptFrame/)
    assert.match(text2, /\*\*Промпт мастер-кадра:\*\* Кадр-промпт 1/)
    assert.equal(JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8')).agentTask.type, 'master-frames')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createAgentTask: отклоняет неизвестный тип и пустой шот-лист', () => {
  const { root, dir } = makeProject()
  try {
    assert.throws(() => createAgentTask(root, 'Проект', { type: 'video' }), /тип задания/)
    writeFileSync(join(dir, 'шотлист.json'), JSON.stringify({ project: 'Пусто', shots: [] }), 'utf8')
    assert.throws(() => createAgentTask(root, 'Проект', { type: 'blender3d' }), /нет кадров/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('saveShotlist: проверяет agentTask и умеет его очищать', () => {
  const { root, dir } = makeProject()
  try {
    const file = join(dir, 'шотлист.json')
    const data = JSON.parse(readFileSync(file, 'utf8'))
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: data.shots, agentTask: 'x' }), /объект или null/)
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: data.shots, agentTask: { type: 'bad' } }), /неизвестный тип задания/)
    const bad = { id: '1', type: 'blender3d', title: '3D', status: 'в работе', file: 'f', createdAt: 'x', shots: [], лишнее: 1 }
    assert.throws(() => saveShotlist(dir, 'шотлист.json', { shots: data.shots, agentTask: bad }), /неизвестное поле/)
    const good = {
      id: '20261220-120000-blender3d', type: 'blender3d', title: '3D в Blender', status: 'в работе',
      file: 'задания/20261220-120000 — 3D в Blender.md', createdAt: '2026-12-20T12:00:00.000Z', shots: ['1', '2'],
    }
    const saved = saveShotlist(dir, 'шотлист.json', { shots: data.shots, agentTask: good })
    assert.equal(saved.agentTask.title, '3D в Blender')
    const cleared = saveShotlist(dir, 'шотлист.json', { shots: data.shots, agentTask: null })
    assert.equal(cleared.agentTask, null)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).agentTask, undefined)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createAgentTask: «По услуге» пишет услугу, бюджет и экономию', () => {
  const { root, dir } = makeProject()
  try {
    const file = join(dir, 'шотлист.json')
    const data = JSON.parse(readFileSync(file, 'utf8'))
    data.service = 'v2'
    writeFileSync(file, JSON.stringify(data, null, 2), 'utf8')

    const result = createAgentTask(root, 'Проект', { type: 'service' })
    assert.equal(result.ok, true)
    assert.equal(result.agentTask.type, 'service')
    assert.match(result.file, /По услуге/)
    const text = readFileSync(join(dir, result.file), 'utf8')
    assert.match(text, /# Задание агенту — По услуге/)
    assert.match(text, /\*\*Услуга:\*\* V2 · Короткий ИИ-клип для соцсетей/)
    assert.match(text, /\*\*Бюджет генераций:\*\* до 1 мастер-кадра \+ до 1 ИИ-видео/)
    assert.match(text, /## Бюджет генераций и экономия/)
    assert.match(text, /Максимум 1 мастер-кадр \+ 1 ИИ-видео/)
    assert.match(text, /Сначала локальный слой/)
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).agentTask.type, 'service')

    const simple = makeProject()
    try {
      assert.throws(() => createAgentTask(simple.root, 'Проект', { type: 'service' }), /сначала выбери услугу/)
    } finally {
      rmSync(simple.root, { recursive: true, force: true })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
