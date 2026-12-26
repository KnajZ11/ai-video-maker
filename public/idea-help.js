// «Доработать» описание кадра: AI Video Maker задаёт недостающие вопросы и собирает черновик
// без ИИ, а кнопка «Попросить агента» пишет заявку в задания\ проекта.

import { h, api, showPlanModal } from './lib.js'

const FIELD_DEFS = [
  { key: 'place', label: 'Где это и что вокруг', placeholder: 'ночной серпантин, мокрый асфальт, фонари' },
  { key: 'light', label: 'Свет и время', placeholder: 'ночь, свет фар, блики на асфальте' },
  { key: 'focus', label: 'Что важно показать', placeholder: 'логотип на двери, блик на диске, взгляд героя' },
  { key: 'sound', label: 'Звук', placeholder: 'гул двигателя, шум дождя (необязательно)' },
]
const LABELS = { place: 'Где это', light: 'Свет и время', focus: 'Важно показать', sound: 'Звук' }

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function splitIdea(text) {
  let rest = String(text || '').trim()
  const out = { place: '', light: '', focus: '', sound: '', base: '' }
  for (const def of FIELD_DEFS) {
    const re = new RegExp(`${escapeRe(LABELS[def.key])}:\\s*(.*?)(?=\\.(?:\\s|$))`)
    const match = rest.match(re)
    if (match) {
      out[def.key] = match[1].trim()
      rest = rest.replace(match[0], ' ').trim()
    }
  }
  rest = rest.replace(/(?:^|\s)Ракурс:\s*[^.]*\.?/g, ' ').replace(/\s{2,}/g, ' ').trim()
  out.base = rest.replace(/^[.\s]+|[.\s]+$/g, '')
  return out
}

export function composeIdea({ base, place, light, focus, sound, shotType }) {
  const parts = []
  const stem = String(base || '').trim().replace(/[.\s]+$/, '')
  if (stem) parts.push(`${stem}.`)
  const extras = [
    ['Где это', place, '.'],
    ['Свет и время', light, '.'],
    ['Важно показать', focus, '.'],
    ['Звук', sound, '.'],
  ]
  for (const [label, value, tail] of extras) {
    const clean = String(value || '').trim().replace(/[.\s]+$/, '')
    if (clean) parts.push(`${label}: ${clean}${tail}`)
  }
  if (shotType) {
    const short = String(shotType.short || '').trim().replace(/\.?$/, '.')
    parts.push(`Ракурс: ${shotType.title} — ${short}`)
  }
  return parts.join(' ')
}

// В JS \b не работает для кириллицы: конец русского слова проверяем просмотром вперёд.
const END = '(?![а-яёa-z])'

export function analyzeIdea(text) {
  const t = String(text || '').toLowerCase().replace(/ракурс:\s*[^.]*\.?/g, ' ')
  return [
    { label: 'что в кадре', ok: t.trim().length >= 3 },
    { label: 'что происходит (действие)', ok: /(?:аю|яю|ую|ею|юсь|усь|ает|яет|еет|ует|ит|ет|ут|ют|ат|ят|ал|ил|ел|ала|ила|ела|али|или|ели|ать|ить|ыть|еть|ться|ешь|ишь|ем|им)(?![а-яёa-z])/.test(t) },
    { label: 'где это и что вокруг', ok: new RegExp(`(?:дорог|трасс|лес${END}|лесу|гор[аыуо]${END}|город|улиц|салон|комнат|берег|озер|мор[еяю]${END}|ноч[ьию]|день|вечер|утр[оа]${END}|двор|гараж|цех${END}|склад|парк${END}|мост${END}|шоссе|асфальт|серпантин|неб[оа]${END}|дом${END}|стен|окн|двер|пол[ея]${END}|внутри|помещен|багажник|коробк|кабин|кафе|офис|крыш|площад|местност|пейзаж|панорам)`).test(t) },
    { label: 'свет и время', ok: new RegExp(`(?:свет|солнц|ноч[ьию]|день|утр[оа]${END}|вечер|закат|рассвет|фонар|фар[аыу]?${END}|неон|тен[ьи]${END}|мокр|дожд|пасмур|ярк|темн|сумрак|блик|луч|ламп)`).test(t) },
    { label: 'что важно показать', ok: t.length >= 90 || /(?:важно|главное|акцент|детал|логотип|надпис|крупно|взгляд|эмоц|улыбк|фактур|текстур)/.test(t) },
    { label: 'звук', ok: new RegExp(`(?:звук|гул|музык|тишин|скрип|шум|рёв|рев${END}|голос|речь|эхо|свист|гром)`).test(t) },
  ]
}

export function openIdeaHelp({ shot, shotType, projectRel, onApply, onSave }) {
  const currentIdea = String(shot.idea !== undefined ? shot.idea : (shot.prompt || ''))
  const parsed = splitIdea(currentIdea)
  const values = { base: parsed.base, place: parsed.place, light: parsed.light, focus: parsed.focus, sound: parsed.sound }

  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Доработать описание' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }

  const errorBox = h('div', { class: 'small', role: 'alert' })
  const gapsBox = h('div', { class: 'idea-gaps' })
  const resultBox = h('pre', { class: 'idea-result' })
  const compose = () => composeIdea({ ...values, shotType })

  const refresh = () => {
    const text = compose()
    resultBox.textContent = text || 'Пока пусто — напиши хотя бы пару слов.'
    const gaps = analyzeIdea(text)
    gapsBox.replaceChildren(...gaps.map((gap) => h('span', { class: `idea-gap ${gap.ok ? 'ok' : 'miss'}`, text: `${gap.ok ? '✓' : '•'} ${gap.label}` })))
  }

  const baseArea = h('textarea', {
    class: 'idea-base', rows: 3, placeholder: 'Своими словами: что в кадре и что происходит',
    oninput: (event) => { values.base = event.target.value; refresh() },
  }, values.base)

  const fieldInputs = FIELD_DEFS.map((def) => h('label', { class: 'field' },
    h('span', { class: 'field-title', text: def.label }),
    h('input', {
      type: 'text', value: values[def.key], placeholder: def.placeholder,
      oninput: (event) => { values[def.key] = event.target.value; refresh() },
    })))

  const applyButton = h('button', {
    class: 'btn primary', type: 'button', text: 'Вставить в описание',
    onclick: () => {
      const text = compose()
      if (!text) { errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: 'Допиши хотя бы пару слов — вставлять нечего.' })); return }
      onApply(text)
      close()
    },
  })

  const agentButton = h('button', {
    class: 'btn agent-task', type: 'button', text: 'Попросить агента',
    onclick: async () => {
      applyButton.disabled = true
      agentButton.disabled = true
      errorBox.replaceChildren()
      try {
        const text = compose()
        if (text && text !== currentIdea) onApply(text)
        await onSave()
        const result = await api('/api/refine-request?rel=' + encodeURIComponent(projectRel), {
          method: 'POST', body: JSON.stringify({ shotId: String(shot.id) }),
        })
        close()
        showPlanModal({
          title: `Заявка агенту: доработать кадр #${shot.id}`,
          subtitle: `${shot.title || 'без названия'} · файл: ${result.file}`,
          planText: result.taskText,
          planFile: result.file,
        })
      } catch (error) {
        errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
        applyButton.disabled = false
        agentButton.disabled = false
      }
    },
  })

  overlay.appendChild(h('div', { class: 'modal modal-mid idea-modal' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: `Доработать — кадр #${shot.id} «${shot.title || 'без названия'}»` }),
        h('p', { class: 'muted small', text: shotType ? `Ракурс: ${shotType.title} — ${shotType.short}` : 'Ракурс не выбран — можно выбрать в карточке.' })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('p', { class: 'task-warning', text: 'AI Video Maker не сочиняет за тебя: он добавляет к твоим словам то, что ты укажешь. Полную переработку текста и промптов сделаю я по кнопке «Попросить агента».' }),
    h('label', { class: 'field' },
      h('span', { class: 'field-title', text: 'Твоё описание' }),
      baseArea),
    h('div', { class: 'idea-check' },
      h('div', { class: 'field-title', text: 'Что уже есть в описании' }),
      gapsBox),
    h('div', { class: 'idea-fields' }, fieldInputs),
    h('div', { class: 'field' },
      h('span', { class: 'field-title', text: 'Получится так' }),
      resultBox),
    errorBox,
    h('div', { class: 'modal-actions' },
      agentButton,
      h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: close }),
      applyButton),
  ))
  refresh()
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  baseArea.focus()
}
