import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listExamples, createExample, useExample } from '../lib/examples.mjs'

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'studio-examples-'))
  mkdirSync(join(root, 'методички'))
  writeFileSync(join(root, 'методички', 'ПЛАН-ЗАКАЗА.md'), '# План заказа\n\n- **ID / проект:**\n', 'utf8')
  const dir = join(root, 'Проект')
  mkdirSync(dir)
  mkdirSync(join(dir, 'экспорт'))
  writeFileSync(join(dir, 'референсы-фото.png'), 'x')
  const data = {
    project: 'Готовый ролик', kind: 'order', service: 'v2', stylePreset: 'photo', targetDuration: 10, style: '',
    shots: [
      {
        id: '1', title: 'Хук', duration: 4, status: 'готов', block: 'часть 1', idea: 'Кот выходит из-за угла',
        shotType: 'wide', promptFrame: 'мастер-кадр 1', promptVideo: 'видео 1', endsOn: 'Кот уходит',
        photos: ['референсы/1/фото.png'], files: ['референсы/1/звук.wav'],
      },
      { id: '2', title: 'Финал', duration: 5, status: 'принято', idea: 'Кот довольно щурится', shotType: 'wide', promptFrame: 'мастер-кадр 2', promptVideo: 'видео 2' },
    ],
  }
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(data, null, 2) + '\n', 'utf8')
  writeFileSync(join(dir, 'экспорт', 'ролик.mp4'), 'fake-mp4', 'utf8')
  return { root, dir }
}

test('examples: готовый ролик сохраняется в пример и создаёт новый заказ без лишних генераций', () => {
  const { root, dir } = makeRoot()
  try {
    const created = createExample(root, 'Проект', { note: 'ритм и свет' })
    assert.equal(created.example.title, 'Готовый ролик')
    assert.equal(created.example.service, 'v2')
    assert.equal(created.example.shotsCount, 2)
    assert.equal(created.example.videoRel, 'Проект/экспорт/ролик.mp4')
    assert.equal(created.example.note, 'ритм и свет')
    assert.ok(existsSync(join(root, 'материалы', 'примеры-видео', 'examples.json')))
    const list = listExamples(root)
    assert.equal(list.length, 1)
    assert.equal(list[0].id, created.example.id)

    const used = useExample(root, { id: created.example.id, orderId: '2026-12-26-02', title: 'Новый заказ' })
    assert.equal(used.rel, 'Заказы/2026-12-26-02')
    assert.equal(used.service, 'v2')
    assert.equal(used.shots, 2)
    assert.equal(used.targetDuration, 10)
    const orderDir = join(root, 'Заказы', '2026-12-26-02')
    const data = JSON.parse(readFileSync(join(orderDir, 'шотлист.json'), 'utf8'))
    assert.equal(data.service, 'v2')
    assert.equal(data.stylePreset, 'photo')
    assert.equal(data.shots[0].idea, 'Кот выходит из-за угла')
    assert.equal(data.shots[0].promptFrame, 'мастер-кадр 1')
    assert.equal(data.shots[0].shotType, 'wide')
    assert.equal(data.shots[0].endsOn, 'Кот уходит')
    assert.equal(data.shots[0].status, 'идея')
    assert.equal(data.shots[1].status, 'идея')
    assert.equal(data.shots[0].photos, undefined)
    assert.equal(data.shots[0].files, undefined)
    assert.match(readFileSync(join(orderDir, 'README.md'), 'utf8'), /Пример: Готовый ролик/)
    assert.equal(listExamples(root).length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('examples: отказы — нет экспортного видео, нет кадров, плохой пример или дубль заказа', () => {
  const { root, dir } = makeRoot()
  try {
    assert.throws(() => createExample(root, 'Проект', { note: 'x'.repeat(501) }), /заметка к примеру/)
    assert.throws(() => createExample(root, 'Нет папки'), /папка проекта не найдена/)
    const created = createExample(root, 'Проект')
    assert.throws(() => useExample(root, { id: 'нет', orderId: 'x' }), /пример не найден/)
    assert.throws(() => useExample(root, { id: created.example.id }), /не указан ID/)
    assert.throws(() => useExample(root, { id: created.example.id, orderId: '../чужое' }), /ID заказа/)
    useExample(root, { id: created.example.id, orderId: 'dup-example' })
    assert.throws(() => useExample(root, { id: created.example.id, orderId: 'dup-example' }), /уже существует/)

    rmSync(join(dir, 'экспорт', 'ролик.mp4'))
    assert.throws(() => createExample(root, 'Проект'), /нет готового видео/)
    writeFileSync(join(dir, 'экспорт', 'ролик.mp4'), 'fake', 'utf8')
    writeFileSync(join(dir, 'шотлист.json'), JSON.stringify({ project: 'Пусто', shots: [] }), 'utf8')
    assert.throws(() => createExample(root, 'Проект'), /нет кадров/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
