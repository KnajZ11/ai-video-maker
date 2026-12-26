// Сессия проекта: загрузка, обновление, слежение за ревизией и баннер внешних правок.

import { state, setActiveNav, confirmLeave } from './state.js'
import { h, api, showError } from './lib.js'
import { openActivityModal, editLine } from './activity.js'

let renderProjectFn = () => {}

export function bindProjectRender(fn) {
  renderProjectFn = fn
}

export function goHome() {
  window.dispatchEvent(new CustomEvent('studio:go-projects'))
}

export function applyProjectData(data) {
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

export function stopRevisionWatch() {
  if (state.revisionTimer) {
    window.clearInterval(state.revisionTimer)
    state.revisionTimer = null
  }
}

export function updateRemoteBanner() {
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

export function startRevisionWatch() {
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

export async function refreshProject({ ask = true } = {}) {
  if (!state.project) return
  if (ask && !(await confirmLeave())) return
  const rel = state.project.rel
  try {
    const data = await api('/api/project?rel=' + encodeURIComponent(rel))
    applyProjectData(data)
    state.dirty = false
    state.projectMessage = null
    renderProjectFn()
  } catch (error) {
    state.projectMessage = h('div', { class: 'notice fail error-box', text: error.message })
    renderProjectFn()
  }
}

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
    renderProjectFn()
  } catch (error) {
    state.view = 'projects'
    showError(document.getElementById('app'), error)
  }
}

window.addEventListener('studio:open-activity', () => {
  if (state.project) openActivityModal(state.project.rel, state.project.project || state.project.rel)
})
window.addEventListener('studio:refresh-project', () => { refreshProject() })
