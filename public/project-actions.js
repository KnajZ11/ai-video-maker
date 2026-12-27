// Действия проекта: сохранение, сборка промптов, задания, удаление заказа, откат/повтор.

import { state } from './state.js'
import { h, api, fmtSec, showPlanModal, askConfirm, askConflict } from './lib.js'
import { targetFromControls } from './target.js'
import { fitDurations } from './fit.js'
import { styleFromControls } from './project-view.js'
import { openDraftModal } from './draft.js'
import { openAgentTaskModal } from './agent-task.js'
import { openReferenceModal } from './reference-modal.js'

export async function sendProjectSave({ force = false } = {}) {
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

export function applyFit(ctx) {
  ctx.syncDrafts()
  const target = targetFromControls()
  if (target === null) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'Сначала выбери длительность из списка или введи свою цель.' })
    state.targetDraft = target
    ctx.renderProject()
    return
  }
  const mode = document.getElementById('fit-mode')?.value || 'proportional'
  const shots = state.project.shots
  if (!shots.length) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'В шот-листе нет кадров — подгонять нечего.' })
    ctx.renderProject()
    return
  }
  try {
    const durations = fitDurations(shots.map((shot) => Number(shot.duration) || 0), target, mode)
    shots.forEach((shot, index) => { shot.duration = durations[index] })
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    ctx.renderProject()
    return
  }
  state.targetDraft = Math.round(target * 10) / 10
  state.dirty = true
  state.projectMessage = h('div', { class: 'notice ok', text: `Длительности подогнаны под ${fmtSec(target)} с (${mode === 'evenly' ? 'поровну' : 'пропорционально'}). Проверь кадры и нажми «Сохранить».` })
  ctx.renderProject()
}

export async function persistProject(ctx) {
  try {
    return await sendProjectSave()
  } catch (error) {
    if (error.status !== 409) throw error
    const choice = await askConflict({ message: error.message, updatedAt: error.data?.updatedAt })
    if (choice === 'reload') {
      const data = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
      ctx.applyProjectData(data)
      state.dirty = false
      state.projectMessage = h('div', { class: 'notice warn', text: 'Загружена свежая версия с диска. Проверь свои правки перед повторным сохранением.' })
      ctx.renderProject()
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

export async function saveProject(ctx) {
  const saveButton = document.querySelector('.project-bar .btn.primary')
  if (saveButton) saveButton.disabled = true
  try {
    const saved = await persistProject(ctx)
    state.saveLabel = 'Сохранено'
    state.projectMessage = h('div', { class: 'notice ok', text: `Сохранено. Резервная копия прошлой версии: ${saved.backup}` })
    ctx.renderProject()
  } catch (error) {
    state.saveLabel = 'Сохранить'
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    ctx.renderProject()
  }
}

export async function buildPrompts(ctx) {
  ctx.syncDrafts()
  if (!state.styleDraft) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'Сначала выбери стиль ролика и нажми «Сохранить», потом собирай промпты.' })
    ctx.renderProject()
    return
  }
  const button = document.getElementById('build-prompts')
  if (button) { button.disabled = true; button.textContent = 'Собираю…' }
  try {
    await persistProject(ctx)
    const result = await api('/api/build-prompts?rel=' + encodeURIComponent(state.project.rel), { method: 'POST' })
    const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
    ctx.applyProjectData(fresh)
    state.dirty = false
    state.saveLabel = 'Сохранено'
    const skipped = result.skippedCount ? ` Без описания пропущены кадры: ${result.skipped.join(', ')}.` : ''
    state.projectMessage = h('div', { class: 'notice ok', text: `Промпты собраны: ${result.updated} кадр(ов).${skipped} План — ${result.planFile}.` })
    ctx.renderProject()
    showPlanModal({
      title: 'План сборки и промпты',
      subtitle: `${fresh.project || fresh.rel} · стиль: ${result.styleLabel} · файл: ${result.planFile}`,
      planText: result.planText,
      planFile: result.planFile,
    })
  } catch (error) {
    state.saveLabel = 'Сохранить'
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    ctx.renderProject()
  }
}

export function showReferenceModal(ctx) {
  if (!state.project) return
  openReferenceModal({
    project: state.project,
    onSave: async () => {
      ctx.syncDrafts()
      await persistProject(ctx)
    },
    onCreated: async (result) => {
      try {
        const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
        ctx.applyProjectData(fresh)
        state.dirty = false
        state.saveLabel = 'Сохранено'
        state.projectMessage = h('div', { class: 'notice ok', text: `Заявка «Разбор референса» создана: ${result.file}. Скажи мне в чате: «Забери разбор референса из AI Video Maker».` })
        ctx.renderProject()
        showPlanModal({
          title: 'Разбор референса',
          subtitle: `${fresh.project || fresh.rel} · файл: ${result.file}`,
          planText: result.taskText,
          planFile: result.file,
        })
      } catch (error) {
        state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
        ctx.renderProject()
      }
    },
  })
}

export function showDraftModal(ctx) {
  if (!state.project) return
  openDraftModal({
    project: state.project,
    onSave: async () => {
      ctx.syncDrafts()
      await persistProject(ctx)
    },
    onCreated: async (result) => {
      try {
        const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
        ctx.applyProjectData(fresh)
        state.dirty = false
        state.saveLabel = 'Сохранено'
        state.projectMessage = h('div', { class: 'notice ok', text: `Заявка на черновик создана: ${result.file}. Скажи мне в чат: «Забери черновик из AI Video Maker».` })
        ctx.renderProject()
        showPlanModal({
          title: 'Черновик агенту',
          subtitle: `${fresh.project || fresh.rel} · файл: ${result.file}`,
          planText: result.taskText,
          planFile: result.file,
        })
      } catch (error) {
        state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
        ctx.renderProject()
      }
    },
  })
}

export function showAgentTaskModal(ctx) {
  if (!state.project) return
  openAgentTaskModal({
    project: state.project,
    onSave: async () => {
      ctx.syncDrafts()
      await persistProject(ctx)
    },
    onCreated: async (result) => {
      try {
        const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
        ctx.applyProjectData(fresh)
        state.dirty = false
        state.saveLabel = 'Сохранено'
        state.projectMessage = h('div', { class: 'notice ok', text: `Задание создано: ${result.file}. Все кадры — «в работе». Скажи мне в чат: «Забери задание из AI Video Maker».` })
        ctx.renderProject()
        showPlanModal({
          title: `Задание агенту: ${result.title}`,
          subtitle: `${fresh.project || fresh.rel} · файл: ${result.file} · статус: в работе`,
          planText: result.taskText,
          planFile: result.file,
        })
      } catch (error) {
        state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
        ctx.renderProject()
      }
    },
  })
}

export async function deleteCurrentOrder(ctx) {
  const ok = await askConfirm({
    title: `Удалить заказ ${state.project.project || ''}?`,
    text: 'Папка заказа переедет в Заказы\\.корзина — оттуда её можно вернуть вручную. Проекты и память не затрагиваются.',
    confirmText: 'Удалить заказ',
  })
  if (!ok) return
  try {
    await api('/api/orders?rel=' + encodeURIComponent(state.project.rel), { method: 'DELETE' })
    state.dirty = false
    ctx.goHome()
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    ctx.renderProject()
  }
}

export function addShot(ctx) {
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
  ctx.syncDrafts()
  state.dirty = true
  ctx.renderProject()
  const inputs = document.querySelectorAll('.shot-card .shot-title input')
  inputs[inputs.length - 1]?.focus()
}

export async function deleteShot(index, ctx) {
  const shot = state.project.shots[index]
  if (!shot) return
  const ok = await askConfirm({
    title: `Удалить кадр #${shot.id}?`,
    text: `«${shot.title || 'без названия'}» исчезнет из списка. Файл изменится только после «Сохранить»; при сохранении останется .bak.`,
    confirmText: 'Удалить кадр',
  })
  if (!ok) return
  ctx.syncDrafts()
  state.project.shots.splice(index, 1)
  state.dirty = true
  ctx.renderProject()
}

export function moveShot(index, delta, ctx) {
  const shots = state.project?.shots
  if (!shots) return
  const target = index + delta
  if (target < 0 || target >= shots.length) return
  ctx.syncDrafts()
  const [shot] = shots.splice(index, 1)
  shots.splice(target, 0, shot)
  state.dirty = true
  state.saveLabel = 'Сохранить'
  ctx.renderProject()
}

export async function moveProjectHistory(direction, ctx) {
  if (!state.project) return
  if (state.dirty) {
    state.projectMessage = h('div', { class: 'notice warn', text: 'Сначала сохрани или сбрось несохранённые правки: откат возвращает сохранённую версию.' })
    ctx.renderProject()
    return
  }
  const label = direction === 'undo' ? 'Откат' : 'Повтор'
  try {
    const result = await api(`/api/project/${direction}?rel=` + encodeURIComponent(state.project.rel), {
      method: 'POST', headers: { 'X-Studio-Actor': 'owner' },
      body: JSON.stringify({ expectedRevision: state.project.revision }),
    })
    const fresh = await api('/api/project?rel=' + encodeURIComponent(state.project.rel))
    ctx.applyProjectData(fresh)
    state.dirty = false
    state.saveLabel = 'Сохранено'
    state.projectMessage = h('div', { class: 'notice ok', text: `${label}: ${result.text}. Ревизия ${result.revision}.` })
    ctx.renderProject()
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice warn error-box', text: `${label} не выполнен: ${error.message}` })
    ctx.renderProject()
  }
}
