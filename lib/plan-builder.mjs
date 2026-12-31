// Сборка промптов и плана: описание владельца + фото + стиль → мастер-кадр, оживление и маршрут.

import { getStyle, is2DStyle, routeForShot, styleCard } from './styles.mjs'
import { getShotType, shotTypeLine, frameClause, moveClause } from './shot-types.mjs'

const MAX_PROMPT_LEN = 7800
const STORYBOARD_MIN_PANELS = 3
const STORYBOARD_MAX_PANELS = 5
const KEYFRAMES_HINT = ' Для Keyframes: первый кадр — чистый старт, последний — чистый финал; лист раскадровки в генерацию не отправлять.'

const TOOL_HINTS_COMMON = [
  '**Мастер-кадры:** реалистичное фото — Nano Banana; арт — Midjourney; фон и одежда — Seedream; ретушь кожи — Higgsfield; качество до 4K — Magnific.',
  '**Оживление:** по фото — Kling; реклама, техника и движение — Seedance; видео со звуком — Veo; мультик — Hailuo; бесплатно — LTX (лимиты и водяной знак).',
  '**Правка и эффекты:** готовое видео — Runway; трендовые эффекты — PixVerse.',
  'Это подсказка, а не обязательство: версии, цены и права проверять в кабинете; без ответа про бюджет платные подписки не подключать.',
]

export function toolHintsForStyle(styleId) {
  if (styleId === 'motion2d') {
    return [
      'Генерация видео не обязательна: графику, схемы и титры собираю кодом или в браузере.',
      'Если понадобится картинка для фона или персонажа — мастер-кадр генератором: реалистичное фото — Nano Banana, арт — Midjourney.',
    ]
  }
  if (is2DStyle(styleId)) {
    return [
      '2D-кадры — генерация или рисование; оживление — Kling или Hailuo, либо 2D-анимация; Blender не обязателен.',
      ...TOOL_HINTS_COMMON.slice(0, 1),
      TOOL_HINTS_COMMON[3],
    ]
  }
  if (styleId === 'blender3d') {
    return [
      'Основа — Blender; генераторы ниже нужны только если решим делать стилевой кадр или оживление, а не финальный рендер.',
      ...TOOL_HINTS_COMMON,
    ]
  }
  return TOOL_HINTS_COMMON
}

export function effectiveIdea(shot) {
  const raw = shot.idea !== undefined ? shot.idea : shot.prompt
  return String(raw ?? '').trim()
}

function fmtSec(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return String(Math.round(n * 100) / 100)
}

function cleanIdea(shot) {
  return effectiveIdea(shot).replace(/[.\s]+$/, '')
}

function photoRefs(shot) {
  const photos = Array.isArray(shot.photos) ? shot.photos : []
  return photos.length ? ` Референсы (приложить файлы): ${photos.map((p) => String(p).split('/').pop()).join(', ')}.` : ''
}

function negativeTail(negatives) {
  const text = String(negatives || '').trim()
  return text ? ` Не показывать: ${text}.` : ''
}

export function composeFramePrompt(shot, styleId, { styleText = '', negatives = '' } = {}) {
  const idea = cleanIdea(shot)
  if (!idea) return null
  const style = getStyle(styleId)
  const tone = String(styleText || style?.promptStyle || '').trim()
  const title = shot.title ? ` — ${shot.title}` : ''
  const type = getShotType(shot.shotType)
  const angle = frameClause(type) ? ` ${frameClause(type)}` : ''
  const prompt = `${tone ? tone + '. ' : ''}Мастер-кадр ${shot.id}${title}. ${idea}.${angle} Вертикальный кадр 9:16, один статичный кадр, без движения и без текста.${photoRefs(shot)}${negativeTail(negatives)}`
  return prompt.length > MAX_PROMPT_LEN ? prompt.slice(0, MAX_PROMPT_LEN) : prompt
}

export function storyboardPanelCount(shot) {
  const duration = Number(shot?.duration)
  if (!Number.isFinite(duration)) return 4
  return Math.max(STORYBOARD_MIN_PANELS, Math.min(STORYBOARD_MAX_PANELS, Math.round(duration)))
}

export function composeBoardPrompt(shot, styleId, { styleText = '', negatives = '' } = {}) {
  if (styleId === 'blender3d') return null
  const idea = cleanIdea(shot)
  if (!idea) return null
  const style = getStyle(styleId)
  const tone = String(styleText || style?.promptStyle || '').trim()
  const title = shot.title ? ` — ${shot.title}` : ''
  const type = getShotType(shot.shotType)
  const angle = frameClause(type) ? ` ${frameClause(type)}` : ''
  const endsOn = String(shot.endsOn ?? '').trim().replace(/[.\s]+$/, '')
  const ends = endsOn ? ` Финал: ${endsOn}.` : ''
  const panels = storyboardPanelCount(shot)
  const prompt = `${tone ? tone + '. ' : ''}Раскадровка одного плана ${shot.id}${title}: один лист — большой ключевой кадр и лента из ${panels} панелей фаз одного движения от старта к финалу, последовательность слева направо и сверху вниз. ${idea}.${angle}${ends} Одна сцена, один ракурс, одна камера, один герой, одежда, свет и фон во всех панелях; каждая панель — следующий момент того же действия; без подписей и лишнего текста.${photoRefs(shot)}${negativeTail(negatives)}`
  return prompt.length > MAX_PROMPT_LEN ? prompt.slice(0, MAX_PROMPT_LEN) : prompt
}

export function composeVideoPrompt(shot, styleId, { negatives = '' } = {}) {
  const idea = cleanIdea(shot)
  if (!idea) return null
  const title = shot.title ? ` — ${shot.title}` : ''
  const type = getShotType(shot.shotType)
  const camera = moveClause(type) ? ` ${moveClause(type)}` : ' Камера и движение — по задаче кадра.'
  const endsOn = String(shot.endsOn ?? '').trim().replace(/[.\s]+$/, '')
  const ends = endsOn ? ` Финальный кадр: ${endsOn}.` : ''
  const prompt = `Оживление мастер-кадра ${shot.id}${title}: ${idea}.${camera}${ends} Сохранить внешность, одежду, реквизит и фон мастер-кадра; двигать только описанное.${KEYFRAMES_HINT} Длительность ${fmtSec(shot.duration)} с, вертикаль 9:16.${negativeTail(negatives)}`
  return prompt.length > MAX_PROMPT_LEN ? prompt.slice(0, MAX_PROMPT_LEN) : prompt
}

export function buildPlan({ projectName, styleId, styleText, negatives, targetDuration, shots }) {
  const style = getStyle(styleId)
  if (!style) throw new Error(`неизвестный стиль: ${styleId}`)
  const routed = shots.map((shot) => ({ shot, route: routeForShot(styleId) }))
  const total = Math.round(shots.reduce((sum, shot) => sum + (Number(shot.duration) || 0), 0) * 100) / 100
  const hasTarget = targetDuration !== null && targetDuration !== undefined && targetDuration !== '' && Number.isFinite(Number(targetDuration))
  const target = hasTarget ? Number(targetDuration) : null
  const targetLine = target !== null
    ? ` · цель ${fmtSec(target)} с (${Math.abs(total - target) < 0.05 ? 'совпадает' : `${total > target ? '+' : ''}${fmtSec(total - target)} с`})`
    : ''

  const lines = []
  lines.push(`# План сборки — ${projectName || 'проект'}`, '')
  lines.push(`**Стиль:** ${style.label}`, style.description, '')
  const card = styleCard(styleId)
  if (card) {
    lines.push('**Карточка стиля:**')
    for (const [title, text] of [['Свет', card.light], ['Цвет и фактура', card.color], ['Камера и оптика', card.camera], ['Движение', card.motion], ['Когда брать', card.fits], ['Чего избегать', card.avoid]]) {
      lines.push(`- ${title}: ${text}`)
    }
    lines.push('')
  }
  lines.push(`**Объём:** кадров ${shots.length} · общая длина ${fmtSec(total)} с${targetLine}`, '')
  lines.push('**Как работаем:** способ и инструмент под каждый кадр выбираю я; сейчас в работе Syntx, Blender и браузерный рендер — по необходимости, позже инструмент может быть другим.')
  lines.push('')

  lines.push('## Кадры', '')
  for (const { shot, route } of routed) {
    const idea = effectiveIdea(shot)
    const photos = Array.isArray(shot.photos) ? shot.photos : []
    const framePrompt = shot.promptFrame || shot.prompt || ''
    const boardPrompt = styleId !== 'blender3d' ? (shot.promptBoard || '') : ''
    const videoPrompt = shot.promptVideo || ''
    const type = getShotType(shot.shotType)
    lines.push(`### #${shot.id} — ${shot.title || 'без названия'} · ${fmtSec(shot.duration)} с`)
    lines.push(`- **Куда:** ${route.where}`)
    if (type) lines.push(`- **Ракурс:** ${shotTypeLine(type)}`)
    lines.push(`- **Описание своими словами:** ${idea || '— не заполнено —'}`)
    lines.push(`- **Промпт мастер-кадра:** ${framePrompt || '— не собран (заполни описание и нажми «Собери промпты»)'}`)
    if (boardPrompt) lines.push(`- **Промпт раскадровки плана:** ${boardPrompt}`)
    lines.push(`- **Промпт оживления:** ${videoPrompt || '— не собран (заполни описание и нажми «Собери промпты»)'}`)
    if (String(shot.endsOn || '').trim()) lines.push(`- **Финальный кадр (ENDS ON):** ${String(shot.endsOn).trim()}`)
    const files = Array.isArray(shot.files) ? shot.files : []
    lines.push(`- **Фото-референсы:** ${photos.length ? photos.join(', ') : 'нет'}`)
    lines.push(`- **Файлы (звук, речь и др.):** ${files.length ? files.join(', ') : 'нет'}`)
    lines.push(`- **Что сделать:** ${route.todo}`)
    lines.push('')
  }

  lines.push('## Порядок работы')
  style.steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`))
  lines.push('')

  lines.push('## Чем можно сделать (подсказка, не обязательство)')
  for (const hint of toolHintsForStyle(styleId)) lines.push(`- ${hint}`)
  lines.push('')

  lines.push('## Превиз в Blender')
  if (styleId === 'blender3d') {
    lines.push('Стиль требует **полного видео-превиза в Blender по всем кадрам**: болванка, камера по `ШАБЛОН-КАМЕР.md`, движение и тайминг, затем playblast.')
    for (const { shot, route } of routed) lines.push(`- #${shot.id} «${shot.title || 'без названия'}», ${fmtSec(shot.duration)} с — ${route.where}`)
  } else if (styleId === 'photo' || styleId === 'cartoon3d' || styleId === 'mixed') {
    lines.push('Отдельный превиз в Blender не обязателен для каждого кадра: собираю его, если так проще и точнее для сложной камеры, движения или техники (правила — `ШАБЛОН-КАМЕР.md`, `ПРЕВИЗ.md`).')
  } else {
    lines.push('Для выбранного стиля 3D-превиз в Blender не требуется.')
  }
  lines.push('')
  if (styleId !== 'blender3d') {
    lines.push('## Раскадровка плана (лист фаз)')
    lines.push('Для стилей без Blender на каждый кадр собирается один мастер-кадр-раскадровка: большой ключевой кадр и 3–5 панелей фаз одного движения (старт → промежуточные → финал). Лист — для согласования; в Kling и другую видеогенерацию отправлять отдельные чистые кадры: старт и финал через Keyframes или старт + текст, не лист.')
    lines.push('')
  }
  return lines.join('\n')
}
