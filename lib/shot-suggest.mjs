// Подсказка ракурса по описанию кадра, длительности и блоку: детерминированные правила,
// без ИИ и сети. Каждая рекомендация объясняет, почему она выбрана.

import { SHOT_TYPES, getShotType } from './shot-types.mjs'

const RULES = [
  { re: /колес|диск|суппорт|фар[аыу]\b|шильдик|логотип|эмблем|ручк|кнопк|рычаг|педал|замок|ключ|цепочк|фактур|материал|гравировк/i, ids: ['detail'], reason: 'в описании предмет или деталь крупно' },
  { re: /приборк|щиток|стрелк|спидометр|тахометр|циферблат|глаз[а]?\b|взгляд/i, ids: ['macro', 'close'], reason: 'нужна одна деталь на весь кадр' },
  { re: /логотип|эмблем|надпис|шильдик/i, ids: ['macro', 'detail'], reason: 'логотип или надпись — показать крупно' },
  { re: /лицо|лица|улыбк|эмоц|смотрит|смеёт|смеет|поёт|поет|плачет/i, ids: ['close'], reason: 'в кадре лицо и эмоция' },
  { re: /салон|за рул[её]м|из-за рул|лобов|руль|педал|приборк/i, ids: ['pov', 'ots'], reason: 'действие в салоне — взгляд героя' },
  { re: /через плечо|плеч|диалог|разговор|спор|объясня/i, ids: ['ots'], reason: 'диалог или взгляд на кого-то' },
  { re: /коробк|багажник|распаковк|посылк|что внутри|шкатулк/i, ids: ['trunk'], reason: 'распаковка или «что внутри»' },
  { re: /окн[оа]|двер|арк[аи]|ворот|ветк|проём|проем|портал/i, ids: ['frame'], reason: 'есть рамка: окно, дверь или ветки' },
  { re: /дорог|трасс|шоссе|серпантин|поворот|асфальт|перекрёст|перекрест|разметк|обочин/i, ids: ['lines', 'tracking', 'wide', 'low'], reason: 'дорога задаёт линии и движение' },
  { re: /город|лес|горы|поле|озер|мор[ея]\b|берег|пейзаж|крыш|площад|местность|вид сверху|панорам/i, ids: ['establishing', 'top'], reason: 'главное — место и масштаб' },
  { re: /едет|едут|мчит|нес[её]тся|несется|выезжа|проезжа|обгоня|уезжа|гонит|скорост/i, ids: ['tracking', 'wide', 'low'], reason: 'движение — камера едет с объектом' },
  { re: /медленн|плавн|приближ|наезд|внимани/i, ids: ['push'], reason: 'стоит приблизиться к объекту' },
  { re: /ночь|ночн|фонар|неон|фар[ыа]\b|мокр|дожд|отражен|блик/i, ids: ['low', 'detail'], reason: 'ночь и блики любят низкую точку' },
  { re: /отъезд|финал|концовк|в конце|раскрыт|оказывается/i, ids: ['pull', 'establishing'], reason: 'финал — раскрыть место' },
  { re: /рука|держит|берёт|берет|открывает|кладёт|кладет|ставит|нажима/i, ids: ['detail', 'close'], reason: 'действие руками — крупно' },
]

const ORDER = new Map(SHOT_TYPES.map((type, index) => [type.id, index]))

function add(map, id, score, reason) {
  if (!getShotType(id)) return
  const entry = map.get(id) || { id, score: 0, reasons: [] }
  entry.score += score
  if (reason && !entry.reasons.includes(reason)) entry.reasons.push(reason)
  map.set(id, entry)
}

export function suggestShotTypes({ idea = '', duration = null, block = '', limit = 3 } = {}) {
  // Строку «Ракурс: …», дописанную кнопкой «Доработать», не считаем описанием владельца:
  // иначе слова вроде «камера смотрит вверх» дают ложную подсказку про лицо.
  const text = String(idea || '').toLowerCase().replace(/ракурс:\s*[^.]*\.?/g, ' ')
  const scores = new Map()

  // Явное совпадение по описанию весит больше общей подсказки по блоку,
  // а очень короткий кадр важнее слов: движение камера за 1 с не успеет.
  for (const rule of RULES) {
    if (!rule.re.test(text)) continue
    for (const id of rule.ids) add(scores, id, 3, rule.reason)
  }

  const sec = Number(duration)
  if (Number.isFinite(sec) && sec > 0) {
    if (sec <= 1.2) {
      const reason = `короткий кадр (${sec} с) — движение не успеет`
      for (const id of ['static', 'detail', 'macro']) add(scores, id, 7, reason)
    } else if (sec >= 4) {
      const reason = `длинный кадр (${sec} с) — есть время на движение камеры`
      for (const id of ['orbit', 'crane', 'tracking', 'establishing']) add(scores, id, 1.5, reason)
    } else {
      add(scores, 'push', 1, `длительности ${sec} с хватает на лёгкое движение`)
      add(scores, 'close', 1, `длительности ${sec} с хватает на лёгкое движение`)
      add(scores, 'tracking', 1, `длительности ${sec} с хватает на лёгкое движение`)
    }
  }

  const blockText = String(block || '').toLowerCase()
  // В старых проектах (Е36) блок записан как «превыю» — понимаем оба написания.
  if (/превью|превыю|начало|открыва/.test(blockText)) {
    add(scores, 'establishing', 2, 'блок «превью» — сначала показать место')
  }
  if (/салон|интерьер/.test(blockText)) {
    for (const id of ['pov', 'ots', 'detail', 'macro']) add(scores, id, 2, 'блок «салон» — камера рядом с героем')
  }
  if (/финал|конец|концов/.test(blockText)) {
    for (const id of ['pull', 'wide']) add(scores, id, 2, 'финал — открыть место или уйти')
  }

  if (!scores.size) {
    const fallback = Number.isFinite(sec) && sec > 0 && sec <= 1.2
      ? ['static', 'detail', 'macro']
      : Number.isFinite(sec) && sec >= 4
        ? ['wide', 'tracking', 'crane']
        : ['wide', 'push', 'close']
    const reason = 'описание пока короткое — подсказка по длительности'
    for (const id of fallback) add(scores, id, 1, reason)
  }

  const ranked = [...scores.values()].sort((a, b) => b.score - a.score || ORDER.get(a.id) - ORDER.get(b.id))
  return ranked.slice(0, Math.max(1, Math.min(6, Number(limit) || 3))).map((entry) => {
    const type = getShotType(entry.id)
    return { id: entry.id, title: type.title, reason: entry.reasons.join('; ') }
  })
}
