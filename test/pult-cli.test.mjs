import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs, readinessSummary, runCli } from '../lib/pult-cli.mjs'
import { publicServices } from '../lib/services.mjs'

function jsonResponse(status, payload) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(payload) }
}

function collect(extra = {}) {
  const stdout = []
  const stderr = []
  return { stdout, stderr, io: { base: 'http://test.local', stdout: (line) => stdout.push(line), stderr: (line) => stderr.push(line), ...extra } }
}

const PROJECT = {
  project: 'Кот на рации', kind: 'order', revision: 'rev0000000000001', updatedAt: '2026-12-25T10:00:00.000Z',
  targetDuration: 30, lastEdit: { actor: 'agent', summary: 'изменены: #1 (название)' },
  summary: { count: 2, totalDuration: 12, inTier: false, byStatus: { идея: 1, готов: 1 } },
  shots: [
    { id: '1', title: 'Хук', idea: 'Кот у рации', shotType: 'closeup', promptFrame: 'a', promptVideo: 'b', status: 'готов' },
    { id: '2', title: 'Сцена', idea: 'Споттер смотрит', status: 'идея' },
  ],
}

test('pult-cli: разбор флагов, --limit и ошибок', () => {
  const parsed = parseArgs(['patch', 'Заказы/1', '-', '--json', '--limit=5'])
  assert.deepEqual(parsed, { command: 'patch', args: ['Заказы/1', '-'], flags: { json: true, help: false, version: false, limit: 5 } })
  assert.throws(() => parseArgs(['history', 'x', '--limit', '0']), /--limit.*1–100|1 до 100/)
  assert.throws(() => parseArgs(['history', 'x', '--limit', '101']), /--limit/)
  assert.throws(() => parseArgs(['preview', '--bad']), /неизвестный флаг/)
})

test('pult-cli: --help печатает команды и --json', async () => {
  const { stdout, io } = collect()
  assert.equal(await runCli(['--help'], io), 0)
  assert.match(stdout[0], /preview/)
  assert.match(stdout[0], /undo/)
  assert.match(stdout[0], /--json/)
  assert.equal(await runCli([], io), 1)
})

test('pult-cli: preview считает готовность конвейера и отдаёт JSON', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    return jsonResponse(200, PROJECT)
  }
  const human = collect({ fetchImpl })
  assert.equal(await runCli(['preview', 'Заказы/1'], human.io), 0)
  assert.match(human.stdout[0], /Проект: Кот на рации \(заказ\)/)
  assert.match(human.stdout[0], /Конвейер: описания 2\/2 · ракурсы 1\/2 · промпты 1\/2 · готово 1\/2/)
  assert.match(human.stdout[0], /Следующий шаг: выбери ракурс: #2/)
  assert.match(human.stdout[0], /вне допуска 20–60 с/)
  assert.equal(calls[0], 'http://test.local/api/project?rel=' + encodeURIComponent('Заказы/1'))

  const machine = collect({ fetchImpl })
  assert.equal(await runCli(['preview', 'Заказы/1', '--json'], machine.io), 0)
  assert.deepEqual(JSON.parse(machine.stdout[0]), PROJECT)
  assert.equal(readinessSummary({ shots: [] }).next, 'добавь первый кадр')

  const serviced = { ...PROJECT, service: 'v2', services: publicServices() }
  const withService = collect({ fetchImpl: async () => jsonResponse(200, serviced) })
  assert.equal(await runCli(['preview', 'Заказы/1'], withService.io), 0)
  assert.match(withService.stdout[0], /Услуга: V2 · Короткий ИИ-клип для соцсетей/)
  assert.match(withService.stdout[0], /Бюджет генераций: до 1 мастер-кадра \+ до 1 ИИ-видео; если все кадры через ИИ — 2\+2 \(сверх бюджета/)
  assert.match(withService.stdout[0], /Кадров: 2 · 12 с · цель 30 с · 5–15 с/)
})

test('pult-cli: patch сам берёт ревизию, отправляет PATCH и сохраняет человеческий вывод', async () => {
  const requests = []
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options })
    if (url.includes('/api/revision')) return jsonResponse(200, { revision: 'rev0000000000001' })
    return jsonResponse(200, { ok: true, revision: 'rev0000000000002', text: 'изменены: #1 (название)' })
  }
  const dir = mkdtempSync(join(tmpdir(), 'studio-cli-'))
  try {
    const patchFile = join(dir, 'patch.json')
    writeFileSync(patchFile, JSON.stringify({ shotEdits: [{ id: '1', set: { title: 'Новый хук' } }] }), 'utf8')
    const { stdout, io } = collect({ fetchImpl })
    assert.equal(await runCli(['patch', 'Заказы/1', patchFile], io), 0)
    assert.equal(requests.length, 2)
    assert.equal(requests[1].options.method, 'PATCH')
    assert.equal(requests[1].options.headers['X-Studio-Actor'], 'agent')
    const sent = JSON.parse(requests[1].options.body)
    assert.equal(sent.expectedRevision, 'rev0000000000001')
    assert.equal(sent.shotEdits[0].set.title, 'Новый хук')
    assert.match(stdout[0], /^OK Заказы\/1 · ревизия rev0000000000002 · изменены: #1/)

    writeFileSync(patchFile, '\uFEFF' + JSON.stringify({ shotEdits: [{ id: '1', set: { title: 'С BOM' } }] }), 'utf8')
    assert.equal(await runCli(['patch', 'Заказы/1', patchFile, '--json'], collect({ fetchImpl }).io), 0)
    assert.equal(requests.length, 4)
    assert.equal(JSON.parse(requests[3].options.body).shotEdits[0].set.title, 'С BOM')

    const machine = collect({ fetchImpl: async () => jsonResponse(200, { ok: true, revision: 'r2', text: 'ok' }) })
    writeFileSync(patchFile, JSON.stringify({ expectedRevision: 'r1', shotEdits: [] }), 'utf8')
    assert.equal(await runCli(['patch', 'Заказы/1', patchFile, '--json'], machine.io), 0)
    assert.deepEqual(JSON.parse(machine.stdout[0]), { ok: true, revision: 'r2', text: 'ok' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pult-cli: undo/redo/revision/history ходят в свои адреса', async () => {
  const requests = []
  const fetchImpl = async (url, options = {}) => {
    requests.push({ url, options })
    if (url.includes('/api/revision')) return jsonResponse(200, { revision: 'r1', updatedAt: '2026-12-25T10:00:00.000Z', lastEdit: PROJECT.lastEdit })
    if (url.includes('/api/activity')) {
      return jsonResponse(200, {
        events: [
          { at: '2026-12-25T10:03:00.000Z', actor: 'agent', summary: 'откат: изменены: #1 (название)' },
          { at: '2026-12-25T10:02:00.000Z', actor: 'owner', summary: 'сохранение' },
          { at: '2026-12-25T10:01:00.000Z', actor: 'pult', summary: 'заявка' },
        ],
      })
    }
    if (url.includes('/api/project/undo')) return jsonResponse(200, { ok: true, revision: 'r2', text: 'откат: изменены: #1 (название)' })
    return jsonResponse(200, { ok: true, revision: 'r3', text: 'повтор: изменены: #1 (название)' })
  }
  const revision = collect({ fetchImpl })
  assert.equal(await runCli(['revision', 'Заказы/1'], revision.io), 0)
  assert.match(revision.stdout[0], /Ревизия: r1/)
  assert.match(revision.stdout[0], /Последняя правка: агент · изменены: #1/)

  const history = collect({ fetchImpl })
  assert.equal(await runCli(['history', 'Заказы/1', '--limit', '1', '--json'], history.io), 0)
  const historyJson = JSON.parse(history.stdout[0])
  assert.equal(historyJson.total, 3)
  assert.equal(historyJson.events.length, 1)
  assert.match(historyJson.events[0].summary, /^откат:/)

  const undo = collect({ fetchImpl })
  assert.equal(await runCli(['undo', 'Заказы/1'], undo.io), 0)
  assert.match(undo.stdout[0], /откат · ревизия r2 · откат:/)
  const undoRequest = requests.find((item) => item.url.includes('/api/project/undo'))
  assert.equal(undoRequest.options.method, 'POST')
  assert.equal(JSON.parse(undoRequest.options.body).expectedRevision, 'r1')

  const redo = collect({ fetchImpl })
  assert.equal(await runCli(['redo', 'Заказы/1', '--json'], redo.io), 0)
  assert.deepEqual(JSON.parse(redo.stdout[0]), { ok: true, revision: 'r3', text: 'повтор: изменены: #1 (название)' })
})

test('pult-cli: ошибки — конфликт 409, сеть, кривой патч, неизвестный флаг', async () => {
  const conflict = collect({
    fetchImpl: async (url, options = {}) => {
      if (!options.method) return jsonResponse(200, { revision: 'r1' })
      return jsonResponse(409, { error: 'Файл уже изменился', code: 'conflict', revision: 'r1' })
    },
  })
  const dir = mkdtempSync(join(tmpdir(), 'studio-cli-'))
  try {
    const patchFile = join(dir, 'patch.json')
    writeFileSync(patchFile, JSON.stringify({ shotEdits: [{ id: '1', set: { title: 'x' } }] }), 'utf8')
    assert.equal(await runCli(['patch', 'Заказы/1', patchFile, '--json'], conflict.io), 1)
    const errorJson = JSON.parse(conflict.stderr[0])
    assert.equal(errorJson.ok, false)
    assert.equal(errorJson.error.status, 409)
    assert.equal(errorJson.error.data.code, 'conflict')
    assert.match(errorJson.error.message, /изменился/)

    const human = collect({
      fetchImpl: async (url, options = {}) => {
        if (!options.method) return jsonResponse(200, { revision: 'r1' })
        return jsonResponse(409, { error: 'Файл уже изменился', code: 'conflict' })
      },
    })
    assert.equal(await runCli(['patch', 'Заказы/1', patchFile], human.io), 1)
    assert.equal(human.stdout.length, 0)
    assert.match(human.stderr[0], /^Ошибка 409: Файл уже изменился/)

    writeFileSync(patchFile, '{ не json', 'utf8')
    const badPatch = collect({ fetchImpl: async () => jsonResponse(200, {}) })
    assert.equal(await runCli(['patch', 'Заказы/1', patchFile, '--json'], badPatch.io), 1)
    assert.match(JSON.parse(badPatch.stderr[0]).error.message, /не JSON/)

    const offline = collect({ fetchImpl: async () => { throw new TypeError('fetch failed') } })
    assert.equal(await runCli(['preview', 'Заказы/1', '--json'], offline.io), 1)
    assert.match(JSON.parse(offline.stderr[0]).error.message, /не удалось подключиться.*Сервер запущен/)
    assert.equal(JSON.parse(offline.stderr[0]).error.status, null)

    const flag = collect({})
    assert.equal(await runCli(['preview', '--json', '--bad'], flag.io), 1)
    assert.match(JSON.parse(flag.stderr[0]).error.message, /неизвестный флаг/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
