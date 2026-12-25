import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SHOT_TYPES, SHOT_TYPE_GROUPS, getShotType, publicShotTypes, shotTypeLine, frameClause, moveClause } from '../lib/shot-types.mjs'
import { suggestShotTypes } from '../lib/shot-suggest.mjs'
import { createRefineRequest } from '../lib/refine-request.mjs'
import { validateShots, saveShotlist } from '../lib/shotlist.mjs'
import { composeFramePrompt, composeVideoPrompt, buildPlan } from '../lib/plan-builder.mjs'
import { createAgentTask } from '../lib/agent-task.mjs'

test('SHOT_TYPES: каталог ракурсов полон, без повторов и с живыми схемами', () => {
  const ids = SHOT_TYPES.map((type) => type.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids.length, 26)
  const groupIds = SHOT_TYPE_GROUPS.map((group) => group.id)
  for (const type of SHOT_TYPES) {
    assert.ok(groupIds.includes(type.group), `${type.id}: группа ${type.group}`)
    assert.ok(type.title && type.short && type.when && type.avoid && type.lens, `${type.id}: поля`)
    assert.ok(type.frame && type.move && type.preview?.kind && type.preview?.move, `${type.id}: промпт/схема`)
  }
  for (const group of SHOT_TYPE_GROUPS) {
    assert.ok(SHOT_TYPES.some((type) => type.group === group.id), `группа ${group.id} пустая`)
  }
  assert.equal(getShotType('nope'), null)
  assert.equal(getShotType('detail').title, 'Деталь')
  assert.equal(publicShotTypes().length, SHOT_TYPES.length)
  assert.match(shotTypeLine(getShotType('detail')), /Деталь — .*объектив 50–85 мм/)
})

test('validateShots: принимает выбранный ракурс и отклоняет неизвестный', () => {
  const ok = validateShots([{ id: '1', title: 'Кадр', duration: 2, shotType: 'dollyzoom' }])
  assert.equal(ok[0].shotType, 'dollyzoom')
  const empty = validateShots([{ id: '1', title: 'Кадр', duration: 2, shotType: '' }])
  assert.equal('shotType' in empty[0], false)
  assert.throws(() => validateShots([{ id: '1', title: 'Кадр', duration: 2, shotType: 'worm-eye' }]), /неизвестный ракурс/)
  assert.throws(() => validateShots([{ id: '1', title: 'Кадр', duration: 2, shotType: 42 }]), /неизвестный ракурс/)
  assert.throws(() => validateShots([{ id: '1', title: 'Кадр', duration: 2, endsOn: 42 }]), /endsOn/)
  const withEnd = validateShots([{ id: '1', title: 'Кадр', duration: 2, endsOn: 'Машина уходит за лес' }])
  assert.equal(withEnd[0].endsOn, 'Машина уходит за лес')
})

test('ракурс попадает в промпты, план и задание агенту', () => {
  const shot = {
    id: '1', title: 'Хук', duration: 2.5, status: 'идея', block: 'превью',
    idea: 'Машина выезжает из-за поворота', shotType: 'low', endsOn: 'Машина скрывается за лесом', photos: ['референсы/1/товар.png'],
  }
  const frame = composeFramePrompt(shot, 'photo')
  assert.match(frame, /Ракурс: нижний ракурс/)
  assert.match(frame, /Объектив: 24–35 мм/)
  const video = composeVideoPrompt(shot, 'photo')
  assert.match(video, /Движение камеры: камера статична или медленный наезд/)
  assert.match(video, /Финальный кадр: Машина скрывается за лесом\./)
  const plan = buildPlan({ projectName: 'Проект', styleId: 'photo', shots: [shot] })
  assert.match(plan, /- \*\*Ракурс:\*\* Нижний — .*объектив 24–35 мм/)
  assert.match(plan, /- \*\*Финальный кадр \(ENDS ON\):\*\* Машина скрывается за лесом/)
  assert.doesNotMatch(plan, /цель 0 с/)
  const planWithTarget = buildPlan({ projectName: 'Проект', styleId: 'photo', targetDuration: 10, shots: [shot] })
  assert.match(planWithTarget, /цель 10 с/)
  assert.equal(frameClause(getShotType('pov')).includes('от первого лица'), true)
  assert.equal(moveClause(getShotType('pov')).includes('движется сцена'), true)
  assert.equal(frameClause(null), '')
  assert.equal(moveClause(null), '')

  const root = mkdtempSync(join(tmpdir(), 'studio-shottype-'))
  try {
    const dir = join(root, 'Проект')
    mkdirSync(dir)
    writeFileSync(join(dir, 'шотлист.json'), JSON.stringify({ project: 'Проект', stylePreset: 'photo', shots: [shot] }, null, 2), 'utf8')
    saveShotlist(dir, 'шотлист.json', { shots: [shot], stylePreset: 'photo' })
    assert.equal(JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8')).shots[0].shotType, 'low')
    const task = createAgentTask(root, 'Проект', { type: 'master-frames' })
    const text = readFileSync(join(dir, task.file), 'utf8')
    assert.match(text, /\*\*Ракурс:\*\* Нижний —/)
    assert.match(text, /\*\*Финальный кадр \(ENDS ON\):\*\* Машина скрывается за лесом/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('suggestShotTypes: подсказки по описанию, длительности и блоку с причиной', () => {
  const box = suggestShotTypes({ idea: 'Открываю багажник, достаю коробку с товаром', duration: 2.5, block: 'превью' })
  const boxIds = box.map((item) => item.id)
  assert.equal(boxIds[0], 'trunk')
  assert.ok(box[0].reason.includes('распаковка'))
  assert.ok(boxIds.includes('establishing'))
  const withAngleLine = suggestShotTypes({
    idea: 'Открываю багажник, достаю коробку с товаром. Ракурс: Кадр из багажника — Камера внутри коробки или багажника смотрит вверх.',
    duration: 2.5, block: 'превью',
  })
  assert.equal(withAngleLine[0].id, 'trunk')
  assert.equal(withAngleLine.some((item) => item.reason.includes('лицо')), false)
  const legacyBlock = suggestShotTypes({ idea: 'Коробка с товаром', duration: 2, block: 'превыю' })
  assert.ok(legacyBlock.some((item) => item.id === 'establishing' && item.reason.includes('блок «превью»')))
  for (const item of box) assert.ok(item.title && item.reason)

  const short = suggestShotTypes({ idea: 'Машина едет по дороге', duration: 1, block: '' })
  assert.ok(short.some((item) => item.id === 'static' && item.reason.includes('короткий кадр')))
  const long = suggestShotTypes({ idea: 'Машина едет по дороге', duration: 5, block: '', limit: 6 })
  assert.ok(long.some((item) => ['orbit', 'crane', 'establishing'].includes(item.id) && item.reason.includes('длинный кадр')))
  const empty = suggestShotTypes({})
  assert.deepEqual(empty.map((item) => item.id), ['wide', 'close', 'push'])
  assert.ok(empty[0].reason.includes('описание пока короткое'))
  assert.ok(suggestShotTypes({ idea: 'что-то', limit: 99 }).length <= 6)
})

test('createRefineRequest: пишет заявку в задания, не меняя шот-лист', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-refine-'))
  try {
    const dir = join(root, 'Проект')
    mkdirSync(dir)
    const original = {
      project: 'Проект', shots: [
        { id: '1', title: 'Хук', duration: 2.5, status: 'идея', idea: 'Машина у поворота', shotType: 'low', promptFrame: 'Кадр 1' },
      ],
    }
    writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(original, null, 2), 'utf8')
    const result = createRefineRequest(root, 'Проект', { shotId: '1' })
    assert.equal(result.ok, true)
    assert.equal(result.shotId, '1')
    assert.match(result.file, /^задания\/\d{4}-\d{2}-\d{2}-\d{6} — Доработка описаний\.md$/)
    const text = readFileSync(join(dir, result.file), 'utf8')
    assert.match(text, /# Задание агенту — Доработка описаний/)
    assert.match(text, /## Что сделать/)
    assert.match(text, /Не выдумывать того, чего нет/)
    assert.match(text, /\*\*Ракурс:\*\* Нижний —/)
    assert.match(text, /\*\*Как я представляю:\*\* Машина у поворота/)
    assert.match(text, /\*\*Промпт мастер-кадра:\*\* Кадр 1/)
    assert.match(text, /Платные генерации не запускать/)
    assert.equal(readFileSync(join(dir, 'шотлист.json'), 'utf8'), JSON.stringify(original, null, 2))
    assert.equal(existsSync(join(dir, 'шотлист.json.bak')), false)

    const second = createRefineRequest(root, 'Проект', { shotId: '1' })
    assert.match(second.file, /Доработка описаний(?: \(2\))?\.md$/)
    assert.throws(() => createRefineRequest(root, 'Проект', { shotId: '99' }), /не найден/)
    assert.throws(() => createRefineRequest(root, 'Проект', {}), /не указан кадр/)
    assert.throws(() => createRefineRequest(root, 'Нет папки', { shotId: '1' }), /не найдена/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
