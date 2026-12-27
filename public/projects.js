// Карточки кадров проекта: оболочка рабочего стола, состояние и связка модулей.

import { state, confirmLeave } from './state.js'
import { h, fmtTime, askConfirm } from './lib.js'
import { renderShotCard } from './shot-card.js'
import { targetFromControls, targetPanel, updateSummary } from './target.js'
import { openActivityModal, editLine } from './activity.js'
import {
  bindProjectRender, goHome, applyProjectData, updateRemoteBanner, refreshProject, openProject as openProjectSession,
} from './project-session.js'
import {
  servicePanel, stylePanel, pipelineNodes, updatePipelineCard, tasksCard,
  updateTimeline, updateSettingsBrief, settingsBrief, focusShot,
} from './project-view.js'
import {
  saveProject, buildPrompts, showDraftModal, showAgentTaskModal, showReferenceModal,
  deleteCurrentOrder, moveProjectHistory, persistProject, applyFit,
  addShot, deleteShot, moveShot,
} from './project-actions.js'
import { assetsCard } from './assets-panel.js'
import { generationsCard } from './generations.js'
import { openShotReviews } from './reviews.js'
import { openExportModal } from './export-modal.js'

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

const ctx = {
  renderProject: () => renderProject(),
  applyProjectData,
  syncDrafts,
  markDirty,
  goHome,
}
bindProjectRender(renderProject)

export async function openProject(rel) {
  return openProjectSession(rel)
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
      onclick: () => moveProjectHistory('undo', ctx),
    }),
    h('button', {
      class: 'btn ghost small icon-btn', type: 'button', id: 'redo-project', text: '↷',
      title: 'Повторить отменённую правку (Ctrl+Shift+Z)', 'aria-label': 'Повторить отменённую правку',
      onclick: () => moveProjectHistory('redo', ctx),
    }),
  )
  const actions = [
    h('span', { class: 'dirty-note', id: 'dirty-note' }),
    historyButtons,
    h('button', {
      class: 'btn ghost small', type: 'button', id: 'refresh-project', text: 'Обновить',
      title: 'Перечитать файл с диска (если правил агент или другое окно)', onclick: () => refreshProject(),
    }),
    h('button', {
      class: 'btn small', type: 'button', id: 'open-activity', text: 'Лента',
      title: 'Кто и что менял в проекте', onclick: () => openActivityModal(project.rel, project.project || project.rel),
    }),
    h('button', {
      class: 'btn small', type: 'button', id: 'export-project', text: 'Экспорт',
      title: 'Скачать план в Markdown или PDF, сохранить пример', onclick: () => openExportModal({ project }),
    }),
    inOrdersDir ? h('button', { class: 'btn danger', type: 'button', text: 'Удалить заказ', onclick: () => deleteCurrentOrder(ctx) }) : null,
    h('button', { class: 'btn prompt-build', type: 'button', id: 'build-prompts', text: 'Собери промпты', onclick: () => buildPrompts(ctx) }),
    h('button', { class: 'btn agent-task', type: 'button', id: 'agent-task', text: 'Задание агенту', onclick: () => showAgentTaskModal(ctx) }),
    h('button', { class: 'btn draft-agent', type: 'button', id: 'draft-agent', text: 'Черновик агенту', title: 'Оставить заявку на идею или черновик кадров', onclick: () => showDraftModal(ctx) }),
    h('button', { class: 'btn reference-request', type: 'button', id: 'reference-request', text: 'Разбор референса', title: 'Заявка агенту: разобрать видео-пример по таймкодам и предложить кадры', onclick: () => showReferenceModal(ctx) }),
    h('button', {
      class: `btn primary ${state.saveLabel === 'Сохранено' ? 'saved' : ''}`,
      id: 'save-project', type: 'button', text: state.saveLabel || 'Сохранить', onclick: () => saveProject(ctx),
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
    await persistProject(ctx)
    state.saveLabel = 'Сохранено'
    state.projectMessage = null
    renderProject()
  }
  const viewCtx = { focusShot }
  const cardOptions = {
    showExtra: project.fileName === 'шотлист.json',
    projectRel: project.rel,
    shotTypes: state.shotTypes || [],
    shotTypeGroups: state.shotTypeGroups || [],
    onSave: onSaveFromCard,
    onChange: () => { markDirty(); updateSummary(); updatePipelineCard(viewCtx); updateTimeline(focusShot); updateSettingsBrief() },
    onPhotosChange: onAttachmentChange,
    onFilesChange: onAttachmentChange,
  }
  const statusValues = [...new Set(project.shots.map((shot) => shot.status || 'без статуса'))]
  if (state.shotStatus !== 'all' && !statusValues.includes(state.shotStatus)) state.shotStatus = 'all'
  const shotList = h('div', { class: `list shot-list ${state.shotCompact ? 'shot-list--compact' : ''}`, id: 'shot-list' })
  const openReviewCounts = new Map()
  for (const note of project.reviews || []) {
    if (note.resolved) continue
    const key = String(note.shotId)
    openReviewCounts.set(key, (openReviewCounts.get(key) || 0) + 1)
  }
  const renderShotList = () => {
    const query = String(state.shotQuery || '').toLowerCase().replace(/ё/g, 'е').trim()
    const status = state.shotStatus || 'all'
    const filtered = Boolean(query) || status !== 'all'
    const shown = project.shots
      .map((shot, index) => ({ shot, index }))
      .filter(({ shot }) => {
        if (status !== 'all' && (shot.status || 'без статуса') !== status) return false
        if (!query) return true
        return `${shot.id} ${shot.title || ''} ${shot.idea ?? shot.prompt ?? ''} ${shot.shotType || ''}`.toLowerCase().replace(/ё/g, 'е').includes(query)
      })
    const showMove = !filtered && project.shots.length > 1
    shotList.replaceChildren(...(shown.length
      ? shown.map(({ shot, index }) => renderShotCard(shot, index, {
        ...cardOptions,
        showMove,
        onMoveUp: !filtered && index > 0 ? () => moveShot(index, -1, ctx) : null,
        onMoveDown: !filtered && index < project.shots.length - 1 ? () => moveShot(index, 1, ctx) : null,
        reviewCount: openReviewCounts.get(String(shot.id)) || 0,
        onReviews: () => openShotReviews({
          project, shot,
          onData: (notes) => { project.reviews = notes; renderProject() },
        }),
        onDelete: () => deleteShot(index, ctx),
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
          h('div', { class: 'settings-grid' }, servicePanel(ctx), stylePanel(ctx)),
          targetPanel({ onFit: applyFit, onChange: () => { markDirty(); updateSettingsBrief(); updateTimeline(focusShot) } }),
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
    h('div', { class: 'card pipeline-card', id: 'pipeline-card' }, ...pipelineNodes(project, viewCtx)),
    generationsCard(project, { onData: (data) => { project.generations = { ...data, entries: data.entries.slice(0, 20) }; renderProject() } }),
    tasksCard(project, { onError: (error) => { state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message }); renderProject() } }),
    assetsCard(project),
    filterBar,
    shotList,
    h('button', { class: 'btn add-shot', type: 'button', text: '+ Добавить кадр', onclick: () => addShot(ctx) }),
  ))
  renderShotList()
  updateSummary()
  updateTimeline(focusShot)
  updateSettingsBrief()
  if (state.dirty) document.getElementById('dirty-note').textContent = 'есть несохранённые правки'
  updateRemoteBanner()
}

function totalEmpty(total) {
  return total === 0 ? 'Кадров пока нет. Нажми «+ Добавить кадр».' : 'Ничего не найдено — измени поиск или статус.'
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
  moveProjectHistory(undo ? 'undo' : 'redo', ctx)
})
