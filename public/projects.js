// Карточки кадров проекта: цель, стиль, правка, сборка промптов и сохранение.

import { state, setActiveNav, confirmLeave } from './state.js'
import { h, api, fmtSec, fmtTime, showError, askConfirm, askConflict, showPlanModal } from './lib.js'
import { fitDurations } from './fit.js'
import { renderShotCard } from './shot-card.js'
import { openAgentTaskModal } from './agent-task.js'
import { openDraftModal } from './draft.js'
import { targetFromControls, targetPanel, updateSummary } from './target.js'
import { openActivityModal, editLine } from './activity.js'
import { currentService, serviceDescription, serviceBudgetText } from './services.js'

function goHome() {
  window.dispatchEvent(new CustomEvent('studio:go-projects'))
}

function applyProjectData(data) {
  state.project = { ...data, shots: data.shots.map((shot) => ({ ...shot })) }
  state.targetDraft = Number.isFinite(data.targetDuration) ? data.targetDuration : null
  state.styles = Array.isArray(data.styles) ? data.styles : []
  state.shotTypes = Array.isArray(data.shotTypes) ? data.shotTypes : []
  state.shotTypeGroups = Array.isArray(data.shotTypeGroups) ? data.shotTypeGroups : []
  state.styleDraft = data.stylePreset ?? null
  state.settingsOpen = !data.service || !data.stylePreset
  state.remote = null
  state.saveLabel = 'Сохранить'
}

function stopRevisionWatch() {
  if (state.revisionTimer) {
    window.clearInterval(state.revisionTimer)
    state.revisionTimer = null
  }
}

function updateRemoteBanner() {
  const box = document.getElementById('remote-banner')
  if (!box) return
  const remote = state.remote
  if (!remote) {
    box.replaceChildren()
    box.classList.add('hidden')
    return
  }
  box.classList.remove('hidden')
  const who = remote.lastEdit ? editLine(remote.lastEdit) : 'файл изменился на диске'
  const text = state.dirty
    ? `На диске новые правки (${who}). Если сохранить сейчас, AI Video Maker предложит выбрать: оставить свои или загрузить свежие.`
    : `Файл обновлён: ${who}.`
  box.replaceChildren(h('div', { class: 'notice warn sync-banner' },
    h('span', { text }),
    h('button', {
      class: 'btn small', type: 'button', id: 'remote-refresh',
      text: state.dirty ? 'Загрузить новую версию' : 'Показать свежую версию',
      onclick: () => refreshProject(),
    }),
  ))
}

function startRevisionWatch() {
  stopRevisionWatch()
  const tick = async () => {
    if (state.view !== 'project' || !state.project) return
    try {
      const info = await api('/api/revision?rel=' + encodeURIComponent(state.project.rel))
      if (state.view !== 'project' || !state.project) return
      if (info.revision && info.revision !== state.project.revision) {
        const changed = !state.remote || state.remote.revision !== info.revision
        state.remote = info
        if (changed) updateRemoteBanner()
      } else if (state.remote) {
        state.remote = null
        updateRemoteBanner()
      }
    } catch { /* сервер занят или недоступен — не мешаем работе */ }
  }
  state.revisionTimer = window.setInterval(tick, 3500)
  tick()
}

async function refreshProject({ ask = true } = {}) {
  if (!state.project) return
  if (ask && !(await confirmLeave())) return
  const rel = state.project.rel
  try {
    const data = await api('/api/project?rel=' + encodeURIComponent(rel))
    applyProjectData(data)
    state.dirty = false
    state.projectMessage = null
    renderProject()
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProject()
  }
}

window.addEventListener('studio:open-activity', () => {
  if (state.project) openActivityModal(state.project.rel, state.project.project || state.project.rel)
})
window.addEventListener('studio:refresh-project', () => { refreshProject() })

// ---------- Карточки кадров ----------

export async function openProject(rel) {
  state.projectMessage = null
  state.dirty = false
  state.shotQuery = ''
  state.shotStatus = 'all'
  document.getElementById('app').replaceChildren(h('p', { class: 'muted', text: 'Открываю карточки…' }))
  try {
    const data = await api('/api/project?rel=' + encodeURIComponent(rel))
    applyProjectData(data)
    state.view = 'project'
    setActiveNav('projects')
    startRevisionWatch()
    renderProject()
  } catch (error) {
    state.view = 'projects'
    showError(document.getElementById('app'), error)
  }
}

function markDirty() {
  state.dirty = true
  state.saveLabel = 'Сохранить'
  const note = document.getElementById('dirty-note')
  if (note) note.textContent = 'есть несохранённые правки'
  const saveButton = document.getElementById('save-project')
  if (saveButton) {
    saveButton.textContent = 'Сохранить'
    saveButton.classList.remove('saved')
  }
  updateRemoteBanner()
}

function syncDrafts() {
  state.targetDraft = targetFromControls()
  const select = document.getElementById('style-select')
  if (select) state.styleDraft = select.value || null
}

function styleFromControls() {
  const select = document.getElementById('style-select')
  return select ? (select.value || null) : state.styleDraft
}

function styleDescription(id) {
  const found = (state.styles || []).find((item) => item.id === id)
  return found ? found.description : 'Стиль не выбран — от него зависит маршрут: 3D-превиз в Blender, Syntx или 2D-графика.'
}

function servicePanel() {
  const project = state.project
  const current = currentService(project)
  const select = h('select', {
    id: 'service-select', 'aria-label': 'Услуга из прайса',
    onchange: (event) => {
      syncDrafts()
      project.service = event.target.value || null
      state.settingsOpen = true
      markDirty()
      renderProject()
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

function stylePanel() {
  const current = state.styleDraft
  const select = h('select', {
    id: 'style-select',
    onchange: () => {
      state.styleDraft = styleFromControls()
      const note = document.getElementById('style-note')
      if (note) note.textContent = styleDescription(state.styleDraft)
      markDirty()
      updateSettingsBrief()
    },
  },
  h('option', { value: '', selected: !current, text: 'не выбран' }),
  ...(state.styles || []).map((item) => h('option', { value: item.id, selected: item.id === current, text: item.label })))
  return h('div', { class: 'style-panel' },
    h('label', { class: 'field' }, 'В каком стиле делать', select),
    h('div', { class: 'muted small style-note', id: 'style-note', text: styleDescription(current) }),
  )
}

function applyFit() {
  syncDrafts()
  const target = targetFromControls()
  if (target === null) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'Сначала выбери длительность из списка или введи свою цель.' })
    state.targetDraft = target
    renderProject()
    return
  }
  const mode = document.getElementById('fit-mode')?.value || 'proportional'
  const shots = state.project.shots
  if (!shots.length) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'В шот-листе нет кадров — подгонять нечего.' })
    renderProject()
    return
  }
  try {
    const durations = fitDurations(shots.map((shot) => Number(shot.duration) || 0), target, mode)
    shots.forEach((shot, index) => { shot.duration = durations[index] })
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProject()
    return
  }
  state.targetDraft = Math.round(target * 10) / 10
  state.dirty = true
  state.projectMessage = h('div', { class: 'notice ok', text: `Длительности подогнаны под ${fmtSec(target)} с (${mode === 'evenly' ? 'поровну' : 'пропорционально'}). Проверь кадры и нажми «Сохранить».` })
  renderProject()
}

const READY_STATUSES = new Set(['готов', 'принято'])

function normText(value) {
  return String(value || '').toLowerCase().replace(/ё/g, 'е')
}

function shotIds(shots, limit = 6) {
  const ids = shots.slice(0, limit).map((shot) => '#' + shot.id).join(', ')
  return shots.length > limit ? `${ids} и ещё ${shots.length - limit}` : ids
}

function focusShot(shotId, focusIdea = false) {
  const card = document.querySelector(`.shot-card[data-shot-id="${CSS.escape(String(shotId))}"]`)
  if (!card) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  card.classList.add('flash')
  window.setTimeout(() => card.classList.remove('flash'), 1400)
  if (focusIdea) card.querySelector('.idea-input')?.focus({ preventScroll: true })
}

const STATUS_TONE = { 'идея': 'idea', 'в работе': 'work', 'черновик': 'draft', 'принято': 'ok', 'готов': 'ok', 'брак': 'fail' }

function statusTone(status) {
  return STATUS_TONE[status] || 'other'
}

function settingsBrief(project, target) {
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

function updateSettingsBrief() {
  const node = document.getElementById('settings-meta')
  if (!node || !state.project) return
  const target = document.getElementById('target-select') ? targetFromControls() : state.targetDraft
  node.textContent = settingsBrief(state.project, target)
}

function updateTimeline() {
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
      type: 'button', class: `timeline-seg tone-${statusTone(shot.status)}`, style: `flex-grow:${duration}`,
      'data-shot-id': String(shot.id), title: label,
      'aria-label': `Кадр ${label}; перейти к кадру`, onclick: () => focusShot(shot.id),
    },
      h('span', { class: 'timeline-id', text: `#${shot.id}` }),
      h('span', { class: 'timeline-title', text: shot.title || '' }),
    )
  }))
}

async function openTask(rel, name) {
  try {
    const data = await api('/api/task?rel=' + encodeURIComponent(rel) + '&name=' + encodeURIComponent(name))
    showPlanModal({
      title: `Задание: ${data.title || name}`,
      subtitle: `${state.project?.project || rel} · файл: задания/${name}`,
      planText: data.text,
      planFile: `задания/${name}`,
    })
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProject()
  }
}

function tasksCard(project) {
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
        'aria-label': `Открыть файл «${task.name}»`, onclick: () => openTask(project.rel, task.name),
      }),
    ))),
    tasks.length > shown.length ? h('div', { class: 'muted small', text: `Показаны последние ${shown.length}; все файлы — в папке задания.` }) : null,
  )
}

async function moveProjectHistory(direction) {
  if (!state.project) return
  if (state.dirty) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'Сначала сохрани или сбрось несохранённые правки: откат возвращает сохранённую версию.' })
    renderProject()
    return
  }
  const label = direction === 'undo' ? 'Откат' : 'Повтор'
  try {
    const result = await api(`/api/project/${direction}?rel=` + encodeURIComponent(state.project.rel), {
      method: 'POST', headers: { 'X-Studio-Actor': 'owner'},
      body: JSON.stringify({ expectedRevision: state.project.revision }),
    })
    const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
    applyProjectData(fresh)
    state.dirty = false
    state.saveLabel = 'Сохранено'
    state.projectMessage = h('div', { class: 'notice ok', text: `${label}: ${result.text}. Ревизия ${result.revision}.` })
    renderProject()
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice warn error-box', text: `${label} не выполнен: ${error.message}` })
    renderProject()
  }
}

function moveShot(index, delta) {
  const shots = state.project?.shots
  if (!shots) return
  const target = index + delta
  if (target < 0 || target >= shots.length) return
  syncDrafts()
  const [shot] = shots.splice(index, 1)
  shots.splice(target, 0, shot)
  state.dirty = true
  state.saveLabel = 'Сохранить'
  renderProject()
}

function pipelineNodes(project) {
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
  if (!total) {
    next = { text: 'Кадров пока нет. Добавь первый — с него начнётся шот-лист.', label: 'Добавить кадр', run: () => document.querySelector('.add-shot')?.click() }
  } else {
    const noIdea = shots.filter((shot) => !hasIdea(shot))
    const noAngle = shots.filter((shot) => !shot.shotType)
    const noPrompts = shots.filter((shot) => !hasPrompts(shot))
    if (noIdea.length) next = { text: `Заполни «Как я представляю»: ${shotIds(noIdea)}.`, label: 'К первому кадру', run: () => focusShot(noIdea[0].id, true) }
    else if (noAngle.length) next = { text: `Выбери ракурс: ${shotIds(noAngle)} — кнопкой «Выбрать ракурс» в карточке.`, label: 'К первому кадру', run: () => focusShot(noAngle[0].id) }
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

function updatePipelineCard() {
  const box = document.getElementById('pipeline-card')
  if (box && state.project) box.replaceChildren(...pipelineNodes(state.project))
}

function renderProject() {
  const project = state.project
  if (!project) return goHome()
  const inOrdersDir = project.rel.startsWith('Заказы/')
  const kind = project.kind === 'order' || project.kind === 'project' ? project.kind : (inOrdersDir ? 'order' : 'project')
  const kindSelect = h('select', {
    id: 'project-kind', class: `kind-select ${kind === 'order' ? 'order' : ''}`, title: 'Тип: проект (мой) или заказ',
    onchange: (event) => {
      project.kind = event.target.value
      event.target.className = `kind-select ${project.kind === 'order' ? 'order' : ''}`
      markDirty()
    },
  },
  h('option', { value: 'project', selected: kind === 'project', text: 'проект' }),
  h('option', { value: 'order', selected: kind === 'order', text: 'заказ' }))
  const backButton = h('button', {
    class: 'btn ghost', type: 'button', text: '← Все проекты',
    onclick: async () => { if (await confirmLeave()) { state.dirty = false; goHome() } },
  })
  const historyButtons = h('div', { class: 'history-buttons', role: 'group', 'aria-label': 'История правок' },
    h('button', {
      class: 'btn ghost small icon-btn', type: 'button', id: 'undo-project', text: '↶',
      title: 'Отменить последнюю сохранённую правку (Ctrl+Z)', 'aria-label': 'Отменить последнюю правку',
      onclick: () => moveProjectHistory('undo'),
    }),
    h('button', {
      class: 'btn ghost small icon-btn', type: 'button', id: 'redo-project', text: '↷',
      title: 'Повторить отменённую правку (Ctrl+Shift+Z)', 'aria-label': 'Повторить отменённую правку',
      onclick: () => moveProjectHistory('redo'),
    }),
  )
  const actions = [
    h('span', { class: 'dirty-note', id: 'dirty-note' }),
    historyButtons,
    h('button', {
      class: 'btn ghost small', type: 'button', id: 'refresh-project', text: 'Обновить',
      title: 'Перечитать файл с диска (если правил агент или другое окно)',
      onclick: () => refreshProject(),
    }),
    h('button', {
      class: 'btn small', type: 'button', id: 'open-activity', text: 'Лента',
      title: 'Кто и что менял в проекте',
      onclick: () => openActivityModal(project.rel, project.project || project.rel),
    }),
    inOrdersDir ? h('button', { class: 'btn danger', type: 'button', text: 'Удалить заказ', onclick: deleteCurrentOrder }) : null,
    h('button', { class: 'btn prompt-build', type: 'button', id: 'build-prompts', text: 'Собери промпты', onclick: buildPrompts }),
    h('button', { class: 'btn agent-task', type: 'button', id: 'agent-task', text: 'Задание агенту', onclick: showAgentTaskModal }),
    h('button', { class: 'btn draft-agent', type: 'button', id: 'draft-agent', text: 'Черновик агенту', title: 'Оставить заявку на идею или черновик кадров', onclick: showDraftModal }),
    h('button', {
      class: `btn primary ${state.saveLabel === 'Сохранено' ? 'saved' : ''}`,
      id: 'save-project', type: 'button', text: state.saveLabel || 'Сохранить', onclick: saveProject,
    }),
  ].filter(Boolean)
  const agentTask = project.agentTask && typeof project.agentTask === 'object' ? project.agentTask : null
  const messageBox = h('div', { id: 'project-message', role: 'status', 'aria-live': 'polite' })
  if (state.projectMessage) messageBox.replaceChildren(state.projectMessage)
  const onAttachmentChange = (message) => {
    syncDrafts()
    state.dirty = true
    state.saveLabel = 'Сохранить'
    state.projectMessage = h('div', { class: 'notice ok', text: message })
    renderProject()
  }
  const onSaveFromCard = async () => {
    syncDrafts()
    await persistProject()
    state.saveLabel = 'Сохранено'
    state.projectMessage = null
    renderProject()
  }
  const cardOptions = {
    showExtra: project.fileName === 'шотлист.json',
    projectRel: project.rel,
    shotTypes: state.shotTypes || [],
    shotTypeGroups: state.shotTypeGroups || [],
    onSave: onSaveFromCard,
    onChange: () => { markDirty(); updateSummary(); updatePipelineCard(); updateTimeline(); updateSettingsBrief() },
    onPhotosChange: onAttachmentChange,
    onFilesChange: onAttachmentChange,
  }
  const statusValues = [...new Set(project.shots.map((shot) => shot.status || 'без статуса'))]
  if (state.shotStatus !== 'all' && !statusValues.includes(state.shotStatus)) state.shotStatus = 'all'
  const shotList = h('div', { class: `list shot-list ${state.shotCompact ? 'shot-list--compact' : ''}`, id: 'shot-list' })
  const renderShotList = () => {
    const query = normText(state.shotQuery || '').trim()
    const status = state.shotStatus || 'all'
    const filtered = Boolean(query) || status !== 'all'
    const shown = project.shots
      .map((shot, index) => ({ shot, index }))
      .filter(({ shot }) => {
        if (status !== 'all' && (shot.status || 'без статуса') !== status) return false
        if (!query) return true
        return normText(`${shot.id} ${shot.title || ''} ${shot.idea ?? shot.prompt ?? ''} ${shot.shotType || ''}`).includes(query)
      })
    const showMove = !filtered && project.shots.length > 1
    shotList.replaceChildren(...(shown.length
      ? shown.map(({ shot, index }) => renderShotCard(shot, index, {
        ...cardOptions,
        onDelete: () => deleteShot(index),
        showMove,
        onMoveUp: !filtered && index > 0 ? () => moveShot(index, -1) : null,
        onMoveDown: !filtered && index < project.shots.length - 1 ? () => moveShot(index, 1) : null,
      }))
      : [h('div', { class: 'empty', text: totalEmpty(project.shots.length) })]))
    const count = document.getElementById('shot-count')
    if (count) count.textContent = `показано ${shown.length} из ${project.shots.length}`
  }
  const filterBar = h('div', { class: 'shot-filters' },
    h('input', {
      type: 'search', id: 'shot-search', class: 'shot-search',
      placeholder: 'Поиск по кадру, описанию, ракурсу…', value: state.shotQuery || '',
      'aria-label': 'Поиск по кадрам',
      oninput: (event) => { state.shotQuery = event.target.value; renderShotList() },
    }),
    h('select', {
      id: 'shot-status-filter', 'aria-label': 'Фильтр по статусу кадра',
      onchange: (event) => { state.shotStatus = event.target.value; renderShotList() },
    },
    h('option', { value: 'all', selected: state.shotStatus === 'all', text: 'все статусы' }),
    ...statusValues.map((value) => h('option', { value, selected: state.shotStatus === value, text: value }))),
    h('span', { class: 'muted small', id: 'shot-count' }),
    h('button', {
      type: 'button', class: 'btn small ghost', id: 'shot-density',
      'aria-pressed': state.shotCompact ? 'true' : 'false',
      text: state.shotCompact ? 'Подробно' : 'Компактно',
      title: 'Компактный вид: скрыть промпты, фото и служебные поля карточек',
      onclick: () => { state.shotCompact = !state.shotCompact; renderProject() },
    }),
  )

  document.getElementById('app').replaceChildren(h('div', { class: 'stack' },
    h('div', { class: 'project-bar' }, backButton, h('div', { class: 'actions' }, actions)),
    h('div', { class: 'hidden', id: 'remote-banner' }),
    h('div', { class: 'project-title-field' },
      h('div', { class: 'project-title-row' },
        h('input', {
          id: 'project-title', class: 'project-title-input', type: 'text', value: project.project || '',
          placeholder: 'Название проекта', 'aria-label': 'Название проекта',
          oninput: (event) => { project.project = event.target.value; markDirty() },
        }),
        kindSelect,
      ),
      h('p', { class: 'muted small', text: `${project.rel} · файл ${project.fileName} · прошлая версия при сохранении уходит в .bak${project.updatedAt ? ` · обновлён ${fmtTime(project.updatedAt)}` : ''}` }),
      project.lastEdit ? h('p', { class: 'muted small last-edit', id: 'last-edit-line', text: `Последняя правка: ${editLine(project.lastEdit)}` }) : null,
      agentTask ? h('div', { class: 'task-note', id: 'agent-task-note' },
        h('span', { class: 'tag task', text: 'задание агенту' }),
        h('span', { text: `${agentTask.title || agentTask.type} · ${agentTask.status || 'в работе'}${agentTask.file ? ` · ${agentTask.file}` : ''}` }),
      ) : null,
    ),
    h('div', { class: 'card summary-card' },
      h('div', { class: 'chips', id: 'project-summary' }),
      h('details', {
        class: 'settings-drawer', id: 'project-settings',
        open: state.settingsOpen ? 'open' : undefined,
        ontoggle: (event) => { state.settingsOpen = event.target.open },
      },
        h('summary', { class: 'settings-toggle' },
          h('span', { class: 'settings-toggle-title', text: 'Настройки проекта' }),
          h('span', { class: 'settings-meta', id: 'settings-meta', text: settingsBrief(project, state.targetDraft) }),
          h('span', { class: 'settings-chevron', 'aria-hidden': 'true', text: '▾' }),
        ),
        h('div', { class: 'settings-body' },
          h('div', { class: 'settings-grid' }, servicePanel(), stylePanel()),
          targetPanel({ onFit: applyFit, onChange: () => { markDirty(); updateSettingsBrief(); updateTimeline() } }),
          h('div', { class: 'progress hidden', id: 'target-progress' }, h('div', { class: 'progress-fill', id: 'target-fill' })),
          h('div', { class: 'muted small', id: 'target-note' }),
        ),
      ),
      h('div', { class: 'timeline-block' },
        h('div', { class: 'timeline-head' },
          h('span', { class: 'field-title', text: 'Лента кадров' }),
          h('span', { class: 'muted small timeline-meta', id: 'timeline-meta' }),
        ),
        h('div', { class: 'timeline-track', id: 'timeline-track', role: 'group', 'aria-label': 'Лента кадров проекта' }),
      ),
    ),
    messageBox,
    h('div', { class: 'card pipeline-card', id: 'pipeline-card' }, ...pipelineNodes(project)),
    tasksCard(project),
    filterBar,
    shotList,
    h('button', { class: 'btn add-shot', type: 'button', text: '+ Добавить кадр', onclick: addShot }),
  ))
  renderShotList()
  updateSummary()
  updateTimeline()
  updateSettingsBrief()
  if (state.dirty) document.getElementById('dirty-note').textContent = 'есть несохранённые правки'
  updateRemoteBanner()
}

function totalEmpty(total) {
  return total === 0 ? 'Кадров пока нет. Нажми «+ Добавить кадр».' : 'Ничего не найдено — измени поиск или статус.'
}

function addShot() {
  const shots = state.project.shots
  const nums = shots.map((shot) => Number(shot.id)).filter((n) => Number.isInteger(n) && n >= 0)
  const nextId = nums.length ? Math.max(...nums) + 1 : shots.length + 1
  const shot = { id: String(nextId), title: 'новый кадр', duration: 2, status: 'идея', prompt: '' }
  if (state.project.fileName === 'шотлист.json') {
    shot.block = ''
    shot.tool = 'генерация'
    shot.model = ''
  }
  shots.push(shot)
  state.shotQuery = ''
  state.shotStatus = 'all'
  syncDrafts()
  state.dirty = true
  renderProject()
  const inputs = document.querySelectorAll('.shot-card .shot-title input')
  inputs[inputs.length - 1]?.focus()
}

async function deleteShot(index) {
  const shot = state.project.shots[index]
  if (!shot) return
  const ok = await askConfirm({
    title: `Удалить кадр #${shot.id}?`,
    text: `«${shot.title || 'без названия'}» исчезнет из списка. Файл изменится только после «Сохранить»; при сохранении останется .bak.`,
    confirmText: 'Удалить кадр',
  })
  if (!ok) return
  syncDrafts()
  state.project.shots.splice(index, 1)
  state.dirty = true
  renderProject()
}

async function deleteCurrentOrder() {
  const ok = await askConfirm({
    title: `Удалить заказ ${state.project.project || ''}?`,
    text: 'Папка заказа переедет в Заказы\\.корзина — оттуда её можно вернуть вручную. Проекты и память не затрагиваются.',
    confirmText: 'Удалить заказ',
  })
  if (!ok) return
  try {
    await api('/api/orders?rel=' + encodeURIComponent(state.project.rel), { method: 'DELETE' })
    state.dirty = false
    goHome()
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProject()
  }
}

async function sendProjectSave({ force = false } = {}) {
  const shots = state.project.shots
  const bad = shots.find((shot) => !String(shot.title || '').trim() || !(Number(shot.duration) > 0))
  if (bad) throw new Error(`Кадр #${bad.id}: нужны название и длительность больше нуля.`)
  const titleInput = document.getElementById('project-title')
  const projectTitle = (titleInput ? titleInput.value : String(state.project.project || '')).trim()
  if (!projectTitle) throw new Error('Впиши название проекта.')
  const targetDuration = targetFromControls()
  const stylePreset = styleFromControls()
  const kindSelect = document.getElementById('project-kind')
  const kind = kindSelect ? kindSelect.value : (state.project.kind || 'project')
  const service = state.project.service || null
  const body = { shots, targetDuration, stylePreset, project: projectTitle, kind, service }
  if (!force && state.project.revision) body.expectedRevision = state.project.revision
  const saved = await api('/api/project?rel=' + encodeURIComponent(state.project.rel), {
    method: 'PUT', headers: { 'X-Studio-Actor': 'owner' }, body: JSON.stringify(body),
  })
  state.dirty = false
  state.project.project = saved.project ?? projectTitle
  state.project.kind = saved.kind ?? kind
  state.project.service = saved.service ?? null
  state.project.targetDuration = saved.targetDuration
  state.targetDraft = saved.targetDuration
  state.styleDraft = saved.stylePreset
  state.project.summary = saved.summary
  if (saved.revision) state.project.revision = saved.revision
  if (saved.updatedAt) state.project.updatedAt = saved.updatedAt
  if (saved.lastEdit) state.project.lastEdit = saved.lastEdit
  state.remote = null
  return saved
}

async function persistProject() {
  try {
    return await sendProjectSave()
  } catch (error) {
    if (error.status !== 409) throw error
    const choice = await askConflict({ message: error.message, updatedAt: error.data?.updatedAt })
    if (choice === 'reload') {
      const data = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
      applyProjectData(data)
      state.dirty = false
      state.projectMessage = h('div', { class: 'notice warn', text: 'Загружена свежая версия с диска. Проверь свои правки перед повторным сохранением.' })
      renderProject()
      throw new Error('Загружена свежая версия с диска — повтори правку, если она ещё нужна.')
    }
    if (choice === 'overwrite') {
      const saved = await sendProjectSave({ force: true })
      state.projectMessage = h('div', { class: 'notice warn', text: 'Сохранено поверх изменений с диска (свои правки оставлены).' })
      return saved
    }
    throw new Error('Сохранение отменено: файл на диске изменился. Нажми «Обновить», чтобы не потерять чужие правки.')
  }
}

async function saveProject() {
  const saveButton = document.querySelector('.project-bar .btn.primary')
  if (saveButton) saveButton.disabled = true
  try {
    const saved = await persistProject()
    state.saveLabel = 'Сохранено'
    state.projectMessage = h('div', { class: 'notice ok', text: `Сохранено. Резервная копия прошлой версии: ${saved.backup}` })
    renderProject()
  } catch (error) {
    state.saveLabel = 'Сохранить'
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProject()
  }
}

async function buildPrompts() {
  syncDrafts()
  if (!state.styleDraft) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'Сначала выбери стиль ролика и нажми «Сохранить», потом собирай промпты.' })
    renderProject()
    return
  }
  const button = document.getElementById('build-prompts')
  if (button) { button.disabled = true; button.textContent = 'Собираю…' }
  try {
    await persistProject()
    const result = await api('/api/build-prompts?rel=' + encodeURIComponent(state.project.rel), { method: 'POST' })
    const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
    state.project = { ...fresh, shots: fresh.shots.map((shot) => ({ ...shot })) }
    state.targetDraft = Number.isFinite(fresh.targetDuration) ? fresh.targetDuration : null
    state.styleDraft = fresh.stylePreset ?? null
    state.dirty = false
    state.saveLabel = 'Сохранено'
    const skipped = result.skippedCount ? ` Без описания пропущены кадры: ${result.skipped.join(', ')}.` : ''
    state.projectMessage = h('div', { class: 'notice ok', text: `Промпты собраны: ${result.updated} кадр(ов).${skipped} План — ${result.planFile}.` })
    renderProject()
    showPlanModal({
      title: 'План сборки и промпты',
      subtitle: `${fresh.project || fresh.rel} · стиль: ${result.styleLabel} · файл: ${result.planFile}`,
      planText: result.planText,
      planFile: result.planFile,
    })
  } catch (error) {
    state.saveLabel = 'Сохранить'
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProject()
  }
}

function showDraftModal() {
  const project = state.project
  if (!project) return
  openDraftModal({
    project,
    onSave: async () => {
      syncDrafts()
      await persistProject()
    },
    onCreated: async (result) => {
      try {
        const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
        applyProjectData(fresh)
        state.dirty = false
        state.saveLabel = 'Сохранено'
        state.projectMessage = h('div', { class: 'notice ok', text: `Заявка на черновик создана: ${result.file}. Скажи мне в чат: «Забери черновик из AI Video Maker».` })
        renderProject()
        showPlanModal({
          title: 'Черновик агенту',
          subtitle: `${fresh.project || fresh.rel} · файл: ${result.file}`,
          planText: result.taskText,
          planFile: result.file,
        })
      } catch (error) {
        state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
        renderProject()
      }
    },
  })
}

function showAgentTaskModal() {
  const project = state.project
  if (!project) return
  openAgentTaskModal({
    project,
    onSave: async () => {
      syncDrafts()
      await persistProject()
    },
    onCreated: async (result) => {
      try {
        const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
        state.project = { ...fresh, shots: fresh.shots.map((shot) => ({ ...shot })) }
        state.targetDraft = Number.isFinite(fresh.targetDuration) ? fresh.targetDuration : null
        state.styleDraft = fresh.stylePreset ?? null
        state.dirty = false
        state.saveLabel = 'Сохранено'
        state.projectMessage = h('div', { class: 'notice ok', text: `Задание создано: ${result.file}. Все кадры — «в работе». Скажи мне в чат: «Забери задание из AI Video Maker».` })
        renderProject()
        showPlanModal({
          title: `Задание агенту: ${result.title}`,
          subtitle: `${fresh.project || fresh.rel} · файл: ${result.file} · статус: в работе`,
          planText: result.taskText,
          planFile: result.file,
        })
      } catch (error) {
        state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
        renderProject()
      }
    },
  })
}

window.addEventListener('keydown', (event) => {
  const target = event.target
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
  if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return
  if (state.view !== 'project' || !state.project || document.querySelector('.modal-overlay')) return
  const key = String(event.key || '').toLowerCase()
  const undo = key === 'z' && !event.shiftKey
  const redo = (key === 'z' && event.shiftKey) || key === 'y'
  if (!undo && !redo) return
  event.preventDefault()
  moveProjectHistory(undo ? 'undo' : 'redo')
})
