// Панели рабочего стола проекта: услуга/стиль, конвейер, лента кадров, задания.

import { state } from './state.js'
import { h, api, fmtSec, fmtTime, showPlanModal } from './lib.js'
import { currentService, serviceDescription, serviceBudgetText } from './services.js'
import { targetFromControls } from './target.js'

const STATUS_TONE = { 'идея': 'idea', 'в работе': 'work', 'черновик': 'draft', 'принято': 'ok', 'готов': 'ok', 'брак': 'fail' }
const READY_STATUSES = new Set(['готов', 'принято'])

function styleFromControls() {
  const select = document.getElementById('style-select')
  return select ? (select.value || null) : state.styleDraft
}

export function settingsBrief(project, target) {
  const service = currentService(project)
  const styleId = state.styleDraft ?? project?.stylePreset
  const style = (project?.styles || state.styles || []).find((item) => item.id === styleId)
  const parts = [
    service ? `${service.code} · ${service.label}` : 'услуга не выбрана',
    style ? style.label : 'стиль не выбран',
    target !== null && target !== undefined && Number.isFinite(Number(target)) ? `цель ${fmtSec(target)} с` : 'цель не задана',
  ]
  return parts.join(' · ')
}

export function updateSettingsBrief() {
  const node = document.getElementById('settings-meta')
  if (!node || !state.project) return
  const target = document.getElementById('target-select') ? targetFromControls() : state.targetDraft
  node.textContent = settingsBrief(state.project, target)
}

export function servicePanel(ctx) {
  const project = state.project
  const current = currentService(project)
  const select = h('select', {
    id: 'service-select', 'aria-label': 'Услуга из прайса',
    onchange: (event) => {
      ctx.syncDrafts()
      project.service = event.target.value || null
      state.settingsOpen = true
      ctx.markDirty()
      ctx.renderProject()
      document.getElementById('service-select')?.focus()
    },
  },
  h('option', { value: '', selected: !current, text: 'не выбрана' }),
  ...(project.services || []).map((service) => h('option', {
    value: service.id, selected: service.id === project.service, text: `${service.code} · ${service.label}`,
  })))
  return h('div', { class: 'style-panel service-panel' },
    h('label', { class: 'field' }, 'Услуга из прайса', select),
    h('div', { class: 'muted small style-note', id: 'service-note', text: serviceDescription(current) }),
    current ? h('div', { class: 'muted small service-budget', id: 'service-budget', text: serviceBudgetText(project, state.targetDraft) }) : null,
    current ? h('div', { class: 'muted small service-saving', text: `Как не тратить генерации: ${current.saving[0]}` }) : null,
  )
}

const STYLE_CARD_FIELDS = [
  ['look', 'Картинка'], ['light', 'Свет'], ['color', 'Цвет и фактура'], ['camera', 'Камера и оптика'],
  ['motion', 'Движение'], ['fits', 'Когда брать'], ['avoid', 'Чего избегать'],
]

function styleCardNode(style) {
  const card = style?.card
  if (!card) return null
  const rows = STYLE_CARD_FIELDS
    .filter(([key]) => String(card[key] || '').trim())
    .flatMap(([key, label]) => [h('dt', { text: label }), h('dd', { text: card[key] })])
  if (!rows.length) return null
  return h('details', { class: 'style-card', id: 'style-card' },
    h('summary', { text: 'Карточка стиля' }),
    h('dl', { class: 'style-card-grid' }, ...rows),
  )
}

export function stylePanel(ctx) {
  const current = state.styleDraft
  const found = (state.styles || []).find((item) => item.id === current)
  const select = h('select', {
    id: 'style-select',
    onchange: () => {
      state.styleDraft = styleFromControls()
      const next = (state.styles || []).find((item) => item.id === state.styleDraft)
      const note = document.getElementById('style-note')
      if (note) note.textContent = next ? next.description : 'Стиль не выбран — от него зависит маршрут: 3D-превиз в Blender, Syntx или 2D-графика.'
      const host = document.getElementById('style-card-host')
      const card = styleCardNode(next)
      if (host) host.replaceChildren(...(card ? [card] : []))
      ctx.markDirty()
      updateSettingsBrief()
    },
  },
  h('option', { value: '', selected: !current, text: 'не выбран' }),
  ...(state.styles || []).map((item) => h('option', { value: item.id, selected: item.id === current, text: item.label })))
  const description = found?.description
    || 'Стиль не выбран — от него зависит маршрут: 3D-превиз в Blender, Syntx или 2D-графика.'
  return h('div', { class: 'style-panel' },
    h('label', { class: 'field' }, 'В каком стиле делать', select),
    h('div', { class: 'muted small style-note', id: 'style-note', text: description }),
    h('div', { id: 'style-card-host' }, styleCardNode(found)),
  )
}

function shotIds(shots, limit = 6) {
  const ids = shots.slice(0, limit).map((shot) => '#' + shot.id).join(', ')
  return shots.length > limit ? `${ids} и ещё ${shots.length - limit}` : ids
}

export function pipelineNodes(project, ctx = {}) {
  const shots = project.shots || []
  const total = shots.length
  const hasIdea = (shot) => Boolean(String(shot.idea ?? shot.prompt ?? '').trim())
  const hasPrompts = (shot) => Boolean(shot.promptFrame || shot.prompt) && Boolean(shot.promptVideo)
  const readyCount = shots.filter((shot) => READY_STATUSES.has(shot.status)).length
  const stages = [
    { label: 'Описания', done: shots.filter(hasIdea).length },
    { label: 'Ракурсы', done: shots.filter((shot) => Boolean(shot.shotType)).length },
    { label: 'Промпты', done: shots.filter(hasPrompts).length },
    { label: 'Готово', done: readyCount },
  ]
  let next
  const focus = ctx.focusShot || (() => {})
  if (!total) {
    next = { text: 'Кадров пока нет. Добавь первый — с него начнётся шот-лист.', label: 'Добавить кадр', run: () => document.querySelector('.add-shot')?.click() }
  } else {
    const noIdea = shots.filter((shot) => !hasIdea(shot))
    const noAngle = shots.filter((shot) => !shot.shotType)
    const noPrompts = shots.filter((shot) => !hasPrompts(shot))
    if (noIdea.length) next = { text: `Заполни «Как я представляю»: ${shotIds(noIdea)}.`, label: 'К первому кадру', run: () => focus(noIdea[0].id, true) }
    else if (noAngle.length) next = { text: `Выбери ракурс: ${shotIds(noAngle)} — кнопкой «Выбрать ракурс» в карточке.`, label: 'К первому кадру', run: () => focus(noAngle[0].id) }
    else if (noPrompts.length) next = { text: `Собери промпты: у ${noPrompts.length} кадр(ов) нет пары.`, label: 'Собрать промпты', run: () => document.getElementById('build-prompts')?.click() }
    else if (readyCount < total) next = { text: `Промпты готовы. Отметь готовность (${readyCount} из ${total}) или отдай задание агенту.`, label: 'Задание агенту', run: () => document.getElementById('agent-task')?.click() }
    else next = { text: 'Все кадры готовы или приняты — проверь итоговый файл в «Приёмке».', label: 'Приёмка файла', run: () => document.getElementById('nav-qa')?.click() }
  }
  return [
    h('div', { class: 'pipeline-head' },
      h('span', { class: 'field-title', text: 'Конвейер проекта' }),
      h('span', { class: 'muted small', text: `кадров ${total}` })),
    h('div', { class: 'pipeline-grid' }, stages.map((stage) => h('div', { class: 'pipeline-stage' },
      h('div', { class: 'pipeline-row' }, h('span', { text: stage.label }), h('strong', { text: `${stage.done}/${total}` })),
      h('div', { class: 'pipeline-bar' }, h('div', { class: 'pipeline-fill', style: `width:${total ? Math.round(stage.done / total * 100) : 0}%` })),
    ))),
    h('div', { class: 'pipeline-next' },
      h('span', { class: 'small', text: next.text }),
      h('button', { class: 'btn small', type: 'button', id: 'pipeline-next-btn', text: next.label, onclick: next.run })),
  ]
}

export function updatePipelineCard(ctx) {
  const box = document.getElementById('pipeline-card')
  if (box && state.project) box.replaceChildren(...pipelineNodes(state.project, ctx))
}

export async function openTask(rel, name, ctx = {}) {
  try {
    const data = await api('/api/task?rel=' + encodeURIComponent(rel) + '&name=' + encodeURIComponent(name))
    showPlanModal({
      title: `Задание: ${data.title || name}`,
      subtitle: `${state.project?.project || rel} · файл: задания/${name}`,
      planText: data.text,
      planFile: `задания/${name}`,
    })
  } catch (error) {
    if (ctx.onError) ctx.onError(error)
    else console.error('Не открылось задание:', error.message)
  }
}

export function tasksCard(project, ctx = {}) {
  const tasks = Array.isArray(project.tasks) ? project.tasks : []
  if (!tasks.length) return null
  const shown = tasks.slice(0, 5)
  return h('div', { class: 'card tasks-card', id: 'project-tasks' },
    h('div', { class: 'section-row' },
      h('span', { class: 'field-title', text: 'Задания и заявки' }),
      h('span', { class: 'muted small', text: `${tasks.length} · открыть содержимое` }),
    ),
    h('div', { class: 'task-list' }, shown.map((task) => h('div', { class: 'task-row' },
      h('div', { class: 'task-row-main' },
        h('span', { class: 'task-kind', text: task.title }),
        h('span', { class: 'muted small task-file', text: `${fmtTime(task.at)} · ${task.name.replace(/^\d{4}-\d{2}-\d{2}-\d{6}\s+—\s+/, '')}` }),
      ),
      h('button', {
        class: 'btn small ghost', type: 'button', text: 'Открыть',
        'aria-label': `Открыть файл «${task.name}»`, onclick: () => openTask(project.rel, task.name, ctx),
      }),
    ))),
    tasks.length > shown.length ? h('div', { class: 'muted small', text: `Показаны последние ${shown.length}; все файлы — в папке задания.` }) : null,
  )
}

export function focusShot(shotId, focusIdea = false) {
  const card = document.querySelector(`.shot-card[data-shot-id="${CSS.escape(String(shotId))}"]`)
  if (!card) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  card.classList.add('flash')
  window.setTimeout(() => card.classList.remove('flash'), 1400)
  if (focusIdea) card.querySelector('.idea-input')?.focus({ preventScroll: true })
}

export function updateTimeline(focusShot = () => {}) {
  const track = document.getElementById('timeline-track')
  const meta = document.getElementById('timeline-meta')
  if (!track || !meta || !state.project) return
  const shots = state.project.shots || []
  const total = shots.reduce((sum, shot) => { const d = Number(shot.duration); return sum + (Number.isFinite(d) && d > 0 ? d : 0) }, 0)
  const target = document.getElementById('target-select') ? targetFromControls() : state.targetDraft
  const diff = target !== null && target !== undefined && Number.isFinite(Number(target)) ? Math.round((total - Number(target)) * 100) / 100 : null
  const targetText = diff === null ? '' : Math.abs(diff) < 0.05 ? ' · цель совпадает' : ` · цель ${fmtSec(target)} с (${diff > 0 ? '+' : ''}${fmtSec(diff)} с)`
  meta.textContent = shots.length ? `${shots.length} кадр(ов) · ${fmtSec(total)} с${targetText}` : 'кадров пока нет'
  if (!shots.length) {
    track.replaceChildren(h('div', { class: 'timeline-empty', text: 'Добавь кадры — здесь появится лента сцен с длительностями и статусами.' }))
    return
  }
  track.replaceChildren(...shots.map((shot) => {
    const duration = Math.max(0.1, Number(shot.duration) || 0)
    const label = `#${shot.id} ${shot.title || 'без названия'} · ${fmtSec(duration)} с · ${shot.status || 'без статуса'}`
    return h('button', {
      type: 'button', class: `timeline-seg tone-${STATUS_TONE[shot.status] || 'other'}`, style: `flex-grow:${duration}`,
      'data-shot-id': String(shot.id), title: label,
      'aria-label': `Кадр ${label}; перейти к кадру`, onclick: () => focusShot(shot.id),
    },
      h('span', { class: 'timeline-id', text: `#${shot.id}` }),
      h('span', { class: 'timeline-title', text: shot.title || '' }),
    )
  }))
}

export { styleFromControls }
