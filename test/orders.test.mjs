import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createOrder, listProjects, deleteOrder } from '../lib/orders.mjs'

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'studio-orders-'))
  mkdirSync(join(root, 'методички'))
  writeFileSync(join(root, 'методички', 'ПЛАН-ЗАКАЗА.md'), '# План заказа: шаблон A–F\n\n- **ID / проект:**\n- **Канал:**\n', 'utf8')
  return root
}

test('createOrder: создаёт папку, шесть подпапок, README, план и шотлист', () => {
  const root = makeRoot()
  try {
    const created = createOrder(root, { id: '2026-12-20-01', title: 'Сервис на серпантине' })
    assert.equal(created.rel, 'Заказы/2026-12-20-01')
    const order = join(root, 'Заказы', '2026-12-20-01')
    for (const sub of ['кадры', 'клипы', 'музыка', 'голос', 'промпты', 'экспорт']) {
      assert.ok(existsSync(join(order, sub)), `нет папки ${sub}`)
    }
    assert.ok(existsSync(join(order, 'README.md')))
    assert.ok(existsSync(join(order, 'план.md')))
    assert.ok(existsSync(join(order, 'шотлист.json')))
    const list = listProjects(root)
    assert.equal(list.orders.length, 1)
    assert.equal(list.orders[0].name, '2026-12-20-01')
    assert.equal(list.orders[0].shotlist.summary.count, 0)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createOrder: отказ на дубль, плохой ID и обход пути', () => {
  const root = makeRoot()
  try {
    createOrder(root, { id: 'order-1' })
    assert.throws(() => createOrder(root, { id: 'order-1' }), /уже существует/)
    assert.throws(() => createOrder(root, { id: '../чужое' }), /ID заказа/)
    assert.throws(() => createOrder(root, { id: 'a/b' }), /ID заказа/)
    assert.throws(() => createOrder(root, { id: 'CON' }), /зарезервирован/)
    assert.throws(() => createOrder(root, { id: 'ok-2', title: 'x'.repeat(200) }), /название/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('deleteOrder: мягко переносит заказ в скрытую корзину и не трогает чужие пути', () => {
  const root = makeRoot()
  try {
    createOrder(root, { id: 'order-del-1', title: 'Удаляемый' })
    const result = deleteOrder(root, 'Заказы/order-del-1')
    assert.ok(result.movedTo.startsWith('Заказы/.корзина/order-del-1'))
    assert.equal(listProjects(root).orders.length, 0)
    assert.ok(!existsSync(join(root, 'Заказы', 'order-del-1')))
    assert.ok(existsSync(join(root, 'Заказы', '.корзина')))
    assert.throws(() => deleteOrder(root, 'Заказы/order-del-1'), /не найден/)
    assert.throws(() => deleteOrder(root, 'Заказы'), /только заказы/)
    assert.throws(() => deleteOrder(root, '../чужое'), /только заказы/)
    assert.throws(() => deleteOrder(root, 'Заказы/.корзина'), /ID заказа/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('listProjects: видит проект с шотлистом и пропускает служебные папки', () => {
  const root = makeRoot()
  try {
    const projectDir = join(root, 'Проект')
    mkdirSync(projectDir)
    writeFileSync(join(projectDir, 'шотлист.json'), JSON.stringify({ project: 'Проект', shots: [{ id: '1', title: 'x', duration: 2 }] }), 'utf8')
    mkdirSync(join(root, 'инструменты'))
    const list = listProjects(root)
    assert.equal(list.projects.length, 1)
    assert.equal(list.projects[0].rel, 'Проект')
    assert.equal(list.projects[0].shotlist.summary.totalDuration, 2)
    // тип «заказ» можно поставить и корневому проекту; тип «проект» — заказу из папки Заказы
    writeFileSync(join(projectDir, 'шотлист.json'), JSON.stringify({ project: 'Проект', kind: 'order', shots: [{ id: '1', title: 'x', duration: 2 }] }), 'utf8')
    createOrder(root, { id: 'order-kind-1', title: 'Свой проект в заказах' })
    const orderFile = join(root, 'Заказы', 'order-kind-1', 'шотлист.json')
    const orderData = JSON.parse(readFileSync(orderFile, 'utf8'))
    orderData.kind = 'project'
    writeFileSync(orderFile, JSON.stringify(orderData), 'utf8')
    const list2 = listProjects(root)
    assert.deepEqual(list2.projects.map((p) => p.name), ['order-kind-1'])
    assert.deepEqual(list2.orders.map((p) => p.name), ['Проект'])
    assert.equal(list2.projects[0].kind, 'project')
    assert.equal(list2.orders[0].kind, 'order')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('createOrder: услуга из прайса задаёт шаблон и цель по умолчанию', () => {
  const root = makeRoot()
  try {
    const created = createOrder(root, { id: 'v2-order', title: 'Клип', service: 'V2' })
    assert.equal(created.service, 'v2')
    assert.equal(created.targetDuration, 10)
    const orderFile = join(root, 'Заказы', 'v2-order', 'шотлист.json')
    const data = JSON.parse(readFileSync(orderFile, 'utf8'))
    assert.equal(data.service, 'v2')
    assert.equal(data.targetDuration, 10)
    assert.match(readFileSync(join(root, 'Заказы', 'v2-order', 'README.md'), 'utf8'), /Услуга: V2 · Короткий ИИ-клип/)
    assert.equal(listProjects(root).orders[0].shotlist.service, 'v2')

    assert.throws(() => createOrder(root, { id: 'bad-service', service: 'v9' }), /услуга/)
    const plain = createOrder(root, { id: 'plain-order' })
    assert.equal(plain.service, null)
    assert.equal(plain.targetDuration, null)
    assert.equal('service' in JSON.parse(readFileSync(join(root, 'Заказы', 'plain-order', 'шотлист.json'), 'utf8')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
