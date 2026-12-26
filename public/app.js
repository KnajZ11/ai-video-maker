// Точка входа локального приложения AI Video Maker: навигация и запуск первого экрана.

import { state, confirmLeave } from './state.js'
import { api } from './lib.js'
import { showProjects } from './dashboard.js'
import { showQa } from './qa.js'
import { initCommandPalette } from './command.js'

let installPrompt = null

async function loadAppVersion() {
  const node = document.getElementById('app-version')
  if (!node) return
  try {
    const info = await api('/api/health')
    if (!info?.version) throw new Error('версия не пришла')
    node.textContent = `версия ${info.version}`
    if (info.updated) node.title = `обновлено ${info.updated}`
  } catch {
    node.textContent = 'версия недоступна'
  }
}

window.addEventListener('studio:go-projects', () => { showProjects() })

document.getElementById('nav-projects').addEventListener('click', async () => {
  if (state.view === 'project' && state.dirty && !(await confirmLeave())) return
  state.dirty = false
  showProjects()
})

document.getElementById('nav-qa').addEventListener('click', () => {
  showQa()
})

initCommandPalette()

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault()
  installPrompt = event
  document.getElementById('install-app')?.classList.remove('hidden')
})

document.getElementById('install-app')?.addEventListener('click', async () => {
  if (!installPrompt) return
  installPrompt.prompt()
  try { await installPrompt.userChoice } catch { /* пользователь закрыл окно */ }
  installPrompt = null
  document.getElementById('install-app')?.classList.add('hidden')
})

window.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  if (event.key.toLowerCase() !== 's') return
  if (state.view !== 'project') return
  event.preventDefault()
  const saveButton = document.getElementById('save-project')
  if (saveButton && !saveButton.disabled) saveButton.click()
})

window.addEventListener('load', () => {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('[AI Video Maker] service worker не зарегистрирован:', error))
  }
})

window.addEventListener('beforeunload', (event) => {
  if (state.dirty) {
    event.preventDefault()
    event.returnValue = ''
  }
})

loadAppVersion()
showProjects()
