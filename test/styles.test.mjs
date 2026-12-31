import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inferStylePreset, routeForShot, publicStyles, styleCard, is2DStyle } from '../lib/styles.mjs'
import { STYLE_CARD_FIELDS } from '../lib/style-cards.mjs'
import { composeFramePrompt, composeBoardPrompt, storyboardPanelCount, composeVideoPrompt, effectiveIdea, buildPlan, toolHintsForStyle } from '../lib/plan-builder.mjs'
import { buildPromptsForProject } from '../lib/build-service.mjs'

test('inferStylePreset: узнаёт фотореализм и мультфильмы, уважает stylePreset', () => {
  assert.equal(inferStylePreset({ style: 'Фотореалистичная автомобильная съёмка, горный серпантин' }), 'photo')
  assert.equal(inferStylePreset({ style: '3D-анимация в стиле современного полнометражного мультфильма' }), 'cartoon3d')
  assert.equal(inferStylePreset({ style: 'Рисованный 2D-мультфильм для соцсетей' }), 'cartoon2d')
  assert.equal(inferStylePreset({ style: 'Плоская инфографика и motion-графика' }), 'motion2d')
  assert.equal(inferStylePreset({ style: '', stylePreset: 'blender3d' }), 'blender3d')
  assert.equal(inferStylePreset({ style: '' }), null)
  assert.ok(publicStyles().length >= 6)
})

test('карточки стилей: у каждого пресета заполнены все поля, новые 2D-стили распознаются и идут по 2D-маршруту', () => {
  const styles = publicStyles()
  for (const style of styles) {
    const card = style.card
    assert.ok(card, `нет карточки у стиля ${style.id}`)
    for (const [key] of STYLE_CARD_FIELDS) {
      assert.ok(typeof card[key] === 'string' && card[key].length > 10, `пустое поле ${key} у ${style.id}`)
    }
    assert.equal(styleCard(style.id).look, card.look)
  }
  assert.equal(styleCard('nope'), null)
  assert.equal(is2DStyle('cartoon2d'), true)
  for (const id of ['cartoon_classic', 'anime_watercolor', 'retro_cartoon', 'french_comic']) {
    assert.equal(is2DStyle(id), true)
    assert.equal(routeForShot(id).lane, '2d')
    assert.match(routeForShot(id).where, /2D-мультфильм/)
  }
  assert.equal(is2DStyle('photo'), false)
  assert.equal(inferStylePreset({ style: 'Акварельное аниме с большими глазами' }), 'anime_watercolor')
  assert.equal(inferStylePreset({ style: 'Стильный французский комикс' }), 'french_comic')
  assert.equal(inferStylePreset({ style: 'Ретромультик с зерном плёнки' }), 'retro_cartoon')
  assert.equal(inferStylePreset({ style: 'Рисованная классическая анимация' }), 'cartoon_classic')
  assert.equal(inferStylePreset({ style: 'Рисованный 2D-мультфильм' }), 'cartoon2d')
})

test('routeForShot: маршрут зависит только от стиля, без выбора инструмента владельцем', () => {
  assert.equal(routeForShot('blender3d').lane, 'blender')
  assert.match(routeForShot('blender3d').where, /полный видео-превиз/)
  assert.equal(routeForShot('motion2d').lane, 'graphics')
  assert.equal(routeForShot('cartoon2d').lane, '2d')
  assert.equal(routeForShot('photo').lane, 'generation')
  assert.equal(routeForShot('cartoon3d').lane, 'generation')
  assert.equal(routeForShot('mixed').lane, 'mixed')
})

test('composeFramePrompt и composeVideoPrompt: стиль, описание, фото, запреты и длительность', () => {
  const shot = { id: '2', title: 'Олень', duration: 2.5, idea: 'Олень спереди слушает мотор', prompt: 'старый промпт', photos: ['референсы/2/олень.png'] }
  assert.equal(effectiveIdea(shot), 'Олень спереди слушает мотор')
  assert.equal(effectiveIdea({ prompt: 'старый промпт' }), 'старый промпт')
  const frame = composeFramePrompt(shot, 'photo', { styleText: 'киношный свет', negatives: 'лишние логотипы' })
  assert.match(frame, /киношный свет/)
  assert.match(frame, /Мастер-кадр 2 — Олень/)
  assert.match(frame, /один статичный кадр/)
  assert.match(frame, /олень\.png/)
  assert.match(frame, /Не показывать: лишние логотипы/)
  const video = composeVideoPrompt(shot, 'photo', { negatives: 'лишние логотипы' })
  assert.match(video, /Оживление мастер-кадра 2 — Олень/)
  assert.match(video, /Длительность 2\.5 с/)
  assert.equal(composeFramePrompt({ id: '1', title: 'x', duration: 2, idea: '' }, 'photo'), null)
  assert.equal(composeVideoPrompt({ id: '1', title: 'x', duration: 2, idea: '' }, 'photo'), null)
})

test('composeBoardPrompt: лист раскадровки плана для стилей без Blender, 3–5 панелей по длительности', () => {
  const shot = {
    id: '3', title: 'Кот и гайки', duration: 4, idea: 'Кот закручивает гайки на колесе',
    endsOn: 'Кот опускает ключ, колесо на ступице', photos: ['референсы/3/кот.png'],
  }
  assert.equal(storyboardPanelCount({ duration: 2 }), 3)
  assert.equal(storyboardPanelCount({ duration: 4 }), 4)
  assert.equal(storyboardPanelCount({ duration: 6 }), 5)
  const board = composeBoardPrompt(shot, 'cartoon3d', { styleText: '3D-мультфильм', negatives: 'лишние лапы' })
  assert.match(board, /Раскадровка одного плана 3 — Кот и гайки/)
  assert.match(board, /большой ключевой кадр и лента из 4 панелей/)
  assert.match(board, /старт.*финал/i)
  assert.match(board, /Финал: Кот опускает ключ, колесо на ступице/)
  assert.match(board, /один ракурс, одна камера, один герой/)
  assert.match(board, /кот\.png/)
  assert.match(board, /Не показывать: лишние лапы/)
  assert.equal(composeBoardPrompt(shot, 'blender3d'), null)
  assert.equal(composeBoardPrompt({ id: '1', title: 'x', duration: 3, idea: '' }, 'photo'), null)
  const video = composeVideoPrompt(shot, 'photo')
  assert.match(video, /Для Keyframes: первый кадр — чистый старт, последний — чистый финал/)
  assert.match(video, /лист раскадровки в генерацию не отправлять/)
})

test('buildPlan: полный превиз в Blender прописан для всех кадров стиля blender3d', () => {
  const shots = [{ id: '1', title: 'Кадр', duration: 3, idea: 'Машина в повороте', promptFrame: 'Кадр-промпт', promptVideo: 'Видео-промпт' }]
  const plan = buildPlan({ projectName: 'Тест', styleId: 'blender3d', styleText: '3D', targetDuration: 20, shots })
  assert.match(plan, /План сборки — Тест/)
  assert.match(plan, /полного видео-превиза в Blender по всем кадрам/)
  assert.match(plan, /#1 «Кадр», 3 с — Blender — полный видео-превиз/)
  assert.match(plan, /\*\*Промпт мастер-кадра:\*\* Кадр-промпт/)
  assert.match(plan, /\*\*Промпт оживления:\*\* Видео-промпт/)
  assert.doesNotMatch(plan, /\*\*Инструмент:\*\*/)
  assert.match(plan, /## Чем можно сделать \(подсказка, не обязательство\)/)
  assert.match(plan, /\*\*Карточка стиля:\*\*/)
  assert.match(plan, /- Свет: /)
  assert.match(plan, /- Чего избегать: /)
  assert.match(plan, /Nano Banana/)
  assert.match(plan, /Seedance/)
  assert.match(plan, /без ответа про бюджет/)
  assert.ok(plan.indexOf('## Кадры') > 0 && plan.indexOf('## Кадры') < plan.indexOf('## Порядок работы'))
  assert.ok(plan.indexOf('**Промпт мастер-кадра:** Кадр-промпт') < plan.indexOf('## Порядок работы'))
  assert.ok(plan.indexOf('## Порядок работы') < plan.indexOf('## Превиз в Blender'))
})

test('buildPromptsForProject: для blender3d не собирает promptBoard и очищает старый лист', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-blender-'))
  try {
    const dir = join(root, 'Проект')
    mkdirSync(dir)
    const original = {
      project: 'Проект', style: '3D-сцена', stylePreset: 'blender3d', targetDuration: 10,
      shots: [{ id: '1', title: 'Кадр', duration: 3, idea: 'Машина в повороте', promptBoard: 'старый лист' }],
    }
    writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(original, null, 2), 'utf8')
    buildPromptsForProject(root, 'Проект')
    const saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.equal(saved.shots[0].promptBoard, undefined)
    assert.ok(saved.shots[0].promptFrame)
    assert.ok(saved.shots[0].promptVideo)
    const plan = readFileSync(join(dir, 'промпты', 'план-сборки.md'), 'utf8')
    assert.match(plan, /полного видео-превиза в Blender по всем кадрам/)
    assert.doesNotMatch(plan, /## Раскадровка плана \(лист фаз\)/)
    assert.doesNotMatch(plan, /Промпт раскадровки плана/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('toolHintsForStyle: для графики генерация не обязательна, для blender3d основа — Blender', () => {
  const motion = toolHintsForStyle('motion2d').join(' ')
  assert.match(motion, /не обязательна/)
  assert.doesNotMatch(motion, /Seedance/)
  const blender = toolHintsForStyle('blender3d').join(' ')
  assert.match(blender, /Основа — Blender/)
  assert.match(blender, /Nano Banana/)
})

test('buildPromptsForProject: пишет promptFrame и promptVideo, план и бэкап, пропускает пустые', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-build-'))
  try {
    const dir = join(root, 'Проект')
    mkdirSync(dir)
    const original = {
      project: 'Проект', style: 'Фотореалистичная съёмка', stylePreset: 'photo', targetDuration: 20,
      render: '', negatives: 'водяные знаки',
      shots: [
        { id: '1', title: 'Кадр', duration: 3, tool: 'генерация', model: 'kling', idea: 'Олень у обочины', photos: ['референсы/1/олень.png'] },
        { id: '2', title: 'Без описания', duration: 2, tool: 'blender', idea: '' },
      ],
    }
    writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(original, null, 2), 'utf8')
    const result = buildPromptsForProject(root, 'Проект')
    assert.equal(result.updated, 1)
    assert.deepEqual(result.skipped, ['2'])
    assert.equal(result.stylePreset, 'photo')
    const saved = JSON.parse(readFileSync(join(dir, 'шотлист.json'), 'utf8'))
    assert.match(saved.shots[0].promptFrame, /Мастер-кадр 1 — Кадр/)
    assert.match(saved.shots[0].promptFrame, /Олень у обочины/)
    assert.match(saved.shots[0].promptFrame, /олень\.png/)
    assert.match(saved.shots[0].promptBoard, /Раскадровка одного плана 1 — Кадр/)
    assert.match(saved.shots[0].promptBoard, /лента из 3 панелей/)
    assert.match(saved.shots[0].promptBoard, /один герой, одежда, свет и фон/)
    assert.match(saved.shots[0].promptVideo, /Оживление мастер-кадра 1 — Кадр/)
    assert.match(saved.shots[0].promptVideo, /Keyframes/)
    assert.equal(saved.shots[0].prompt, undefined)
    assert.equal(saved.shots[0].idea, 'Олень у обочины')
    assert.equal(saved.shots[1].promptFrame, undefined)
    assert.ok(existsSync(join(dir, 'шотлист.json.bak')))
    assert.ok(existsSync(join(dir, 'промпты', 'план-сборки.md')))
    const plan = readFileSync(join(dir, 'промпты', 'план-сборки.md'), 'utf8')
    assert.match(plan, /Промпт мастер-кадра:\*\* Фотореалистичная съёмка\. Мастер-кадр 1/)
    assert.match(plan, /Промпт раскадровки плана:\*\* Фотореалистичная съёмка\. Раскадровка одного плана 1/)
    assert.match(plan, /## Раскадровка плана \(лист фаз\)/)
    assert.match(plan, /Промпт оживления:\*\* Оживление мастер-кадра 1/)
    assert.match(plan, /Описание своими словами:\*\* — не заполнено —/)
    assert.match(plan, /способ и инструмент под каждый кадр выбираю я/i)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
