// Палитра команд (Ctrl+K): быстрый переход по проектам, кадрам и действиям AI Video Maker.

import { state, confirmLeave } from './state.js'
import { h, api, askConfirm } from './lib.js'
import { showProjects } from './dashboard.js'
import { showQa } from './qa.js'
import { openProject } from './projects.js'

function norm(text) {
  return String(text || '').toLowerCase().replace(/ё/g, 'е')
}

async function leaveCurrent() {
  if (state.view === 'project' && state.dirty && !(await confirmLeave())) return false
  state.dirty = false
  return true
}

function clickId(id) {
  const node = document.getElementById(id)
  if (node && !node.disabled) node.click()
}

function buildActions() {
  const actions = [
    { group: 'Разделы', title: 'Проекты и заказы', hint: 'Главная', keywords: 'projects заказы проекты домой', run: async () => { if (await leaveCurrent()) showProjects() } },
    { group: 'Разделы', title: 'Приёмка файла', hint: 'ffprobe, громкость, контактный лист', keywords: 'qa проверка видео приёмка', run: () => showQa() },
    {
      group: 'Приложение',
      title: 'Завершить AI Video Maker',
      hint: 'остановить локальный сервер',
      keywords: 'quit exit закрыть выключить остановить сервер',
      run: async () => {
        const ok = await askConfirm({
          title: 'Завершить AI Video Maker?',
          text: 'Локальный сервер остановится, окно приложения можно закрыть. Следующий запуск — ярлык «AI Video Maker».',
          confirmText: 'Завершить',
          danger: true,
        })
        if (!ok) return
        try { await api('/api/app/quit', { method: 'POST' }) } catch (error) {
          if (!/сет|fetch|network/i.test(error.message)) throw error
        }
        document.getElementById('app').replaceChildren(h('div', { class: 'card empty', text: 'AI Video Maker остановлен. Окно можно закрыть.' }))
      },
    },
  ]
  const project = state.project
  if (state.view === 'project' && project) {
    actions.push(
      { group: 'Проект', title: 'Сохранить проект', hint: 'Ctrl+S', keywords: 'save сохранить', run: () => clickId('save-project') },
      { group: 'Проект', title: 'Отменить правку', hint: 'Ctrl+Z', keywords: 'undo откат отменить история', run: () => clickId('undo-project') },
      { group: 'Проект', title: 'Повторить правку', hint: 'Ctrl+Shift+Z', keywords: 'redo повтор история', run: () => clickId('redo-project') },
      { group: 'Проект', title: 'Собрать промпты', hint: 'план сборки', keywords: 'prompts промпты собрать план', run: () => clickId('build-prompts') },
      { group: 'Проект', title: 'Задание агенту', hint: '3D, мастер-кадры или по услуге', keywords: 'agent task задание агенту услуга', run: () => clickId('agent-task') },
      { group: 'Проект', title: 'Лента правок', hint: 'кто и что менял', keywords: 'history activity журнал лента правки', run: () => window.dispatchEvent(new CustomEvent('studio:open-activity')) },
      { group: 'Проект', title: 'Экспорт плана', hint: 'Markdown, PDF или пример видео', keywords: 'export pdf markdown скачать печать пример', run: () => clickId('export-project') },
      { group: 'Проект', title: 'Записать генерацию', hint: 'журнал ИИ-запросов и токенов', keywords: 'generation генерация токены расход журнал', run: () => clickId('add-generation') },
      { group: 'Проект', title: 'Разбор референса', hint: 'таймкоды, ритм, свет, звук, рецепт', keywords: 'reference референс разбор видео таймкоды пример', run: () => clickId('reference-request') },
      { group: 'Проект', title: 'Обновить из файла', hint: 'если правил агент', keywords: 'refresh reload обновить перечитать', run: () => window.dispatchEvent(new CustomEvent('studio:refresh-project')) },
      { group: 'Проект', title: 'Добавить кадр', hint: 'новый кадр в конец', keywords: 'add shot кадр добавить', run: () => { document.querySelector('.add-shot')?.click() } },
    )
    for (const shot of project.shots || []) {
      actions.push({
        group: 'Кадры',
        title: `Кадр #${shot.id} — ${shot.title || 'без названия'}`,
        hint: `${shot.duration} с${shot.shotType ? ' · ракурс: ' + shot.shotType : ''}`,
        keywords: `кадр ${shot.id} ${shot.title || ''} ${shot.idea || ''} ${shot.shotType || ''}`,
        run: () => {
          const card = document.querySelector(`.shot-card[data-shot-id="${CSS.escape(String(shot.id))}"]`)
          if (!card) return
          card.scrollIntoView({ behavior: 'smooth', block: 'center' })
          card.classList.add('flash')
          window.setTimeout(() => card.classList.remove('flash'), 1400)
          card.querySelector('.idea-input')?.focus({ preventScroll: true })
        },
      })
    }
  }
  if (Array.isArray(state.projects?.projects) || Array.isArray(state.projects?.orders)) {
    const all = [...(state.projects.projects || []), ...(state.projects.orders || [])]
    for (const item of all) {
      if (state.view === 'project' && state.project?.rel === item.rel) continue
      actions.push({
        group: 'Открыть проект',
        title: item.title || item.name,
        hint: `${item.kind === 'order' ? 'заказ' : 'проект'} · ${item.rel}`,
        keywords: `открыть ${item.rel} ${item.title || ''}`,
        run: async () => { if (await leaveCurrent()) await openProject(item.rel) },
      })
    }
  }
  return actions
}

let paletteClose = null

function closePalette() {
  if (paletteClose) paletteClose()
}

export function openCommandPalette(initialQuery = '') {
  closePalette()
  const previousFocus = document.activeElement
  const overlay = h('div', { class: 'modal-overlay command-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Быстрые команды' })
  const close = () => {
    document.removeEventListener('keydown', onKeyGlobal)
    overlay.remove()
    paletteClose = null
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus({ preventScroll: true })
  }
  paletteClose = close
  const onKeyGlobal = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close() }
  }

  const input = h('input', {
    class: 'command-input', id: 'command-input', type: 'text', value: initialQuery,
    placeholder: 'Найти проект, кадр или действие…', autocomplete: 'off', spellcheck: 'false',
    'aria-label': 'Поиск команды',
  })
  const list = h('div', { class: 'command-list', id: 'command-list', role: 'listbox' })
  let filtered = []
  let active = 0

  const runAction = (action) => {
    if (!action) return
    close()
    Promise.resolve(action.run()).catch((error) => window.alert(error.message || String(error)))
  }

  const render = () => {
    const query = norm(input.value.trim())
    const actions = buildActions()
    filtered = query
      ? actions.filter((action) => norm(`${action.title} ${action.hint || ''} ${action.keywords || ''}`).includes(query))
      : actions
    filtered = filtered.slice(0, 30)
    if (active >= filtered.length) active = 0
    if (!filtered.length) {
      list.replaceChildren(h('div', { class: 'command-empty', text: 'Ничего не нашлось. Попробуй название кадра, проекта или «сохранить».' }))
      return
    }
    let lastGroup = ''
    const nodes = []
    filtered.forEach((action, index) => {
      if (action.group !== lastGroup) {
        lastGroup = action.group
        nodes.push(h('div', { class: 'command-group', text: action.group }))
      }
      nodes.push(h('button', {
        type: 'button', class: `command-item ${index === active ? 'active' : ''}`,
        role: 'option', 'aria-selected': index === active ? 'true' : 'false', 'data-index': index,
        onmouseenter: () => { if (active !== index) { active = index; renderSelection() } },
        onclick: () => runAction(action),
      },
      h('span', { class: 'command-title', text: action.title }),
      action.hint ? h('span', { class: 'command-hint', text: action.hint }) : null))
    })
    list.replaceChildren(...nodes)
    renderSelection(true)
  }

  const renderSelection = (scroll = false) => {
    const items = [...list.querySelectorAll('.command-item')]
    items.forEach((node, index) => {
      node.classList.toggle('active', index === active)
      node.setAttribute('aria-selected', index === active ? 'true' : 'false')
    })
    if (scroll && items[active]) items[active].scrollIntoView({ block: 'nearest' })
  }

  const move = (delta) => {
    if (!filtered.length) return
    active = (active + delta + filtered.length) % filtered.length
    renderSelection(true)
  }

  input.addEventListener('input', () => { active = 0; render() })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); move(1) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
    else if (event.key === 'Enter') { event.preventDefault(); runAction(filtered[active]) }
  })
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKeyGlobal)

  overlay.appendChild(h('div', { class: 'command-box modal' },
    h('div', { class: 'command-search' },
      h('svg', { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'aria-hidden': 'true' },
        h('circle', { cx: '11', cy: '11', r: '7' }), h('path', { d: 'm20 20-3.5-3.5' })),
      input,
      h('kbd', { class: 'kbd', text: 'Esc' })),
    list,
    h('div', { class: 'command-foot muted small' },
      h('span', { text: '↑↓ выбрать · Enter открыть' }),
      h('span', { text: 'Ctrl+K — закрыть' })),
  ))
  document.body.appendChild(overlay)
  render()
  input.focus()
  input.select()
}

export function initCommandPalette() {
  document.getElementById('nav-command')?.addEventListener('click', () => openCommandPalette())
  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      if (paletteClose) closePalette()
      else openCommandPalette()
    }
  })
}
