// Окно выбора ракурса: живые схемы, подсказки по описанию и длительности кадра.

import { h, api } from './lib.js'
import { renderShotPreview } from './shot-preview.js'

function defaultGroups(types) {
  const seen = []
  for (const type of types) {
    if (!seen.some((group) => group.id === type.group)) seen.push({ id: type.group, title: type.group })
  }
  return seen
}

export function openShotPicker({ shot, shotTypes = [], groups = [], onSelect }) {
  const groupList = groups.length ? groups : defaultGroups(shotTypes)
  const current = shotTypes.find((type) => type.id === shot.shotType) || null
  let activeGroup = current?.group || groupList[0]?.id || 'scale'

  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Выбор ракурса' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }

  const choose = (id) => {
    onSelect(id)
    close()
  }

  const hintBox = h('div', { class: 'shot-hints' }, h('span', { class: 'muted small', text: 'Подбираю ракурсы по описанию и длительности…' }))
  const grid = h('div', { class: 'shot-type-grid' })
  const tabs = h('div', { class: 'shot-tabs' })

  const renderTabs = () => {
    tabs.replaceChildren(...groupList.map((group) => h('button', {
      type: 'button', class: `shot-tab ${group.id === activeGroup ? 'active' : ''}`,
      text: group.title, title: group.hint || group.title,
      onclick: () => { activeGroup = group.id; renderTabs(); renderGrid() },
    })))
  }

  const renderGrid = () => {
    const types = shotTypes.filter((type) => type.group === activeGroup)
    grid.replaceChildren(...types.map((type) => h('button', {
      type: 'button', class: `shot-type-card ${type.id === shot.shotType ? 'selected' : ''}`,
      'data-type': type.id, title: `${type.when} Не бери: ${type.avoid}`,
      onclick: () => choose(type.id),
    },
    h('div', { class: 'shot-type-preview' }, renderShotPreview(type)),
    h('div', { class: 'shot-type-body' },
      h('div', { class: 'shot-type-head' },
        h('h4', { text: type.title }),
        type.lens ? h('span', { class: 'shot-type-lens', text: type.lens }) : null),
      h('p', { class: 'shot-type-short', text: type.short }),
      h('p', { class: 'shot-type-meta' }, h('b', { text: 'Когда: ' }), type.when),
      h('p', { class: 'shot-type-meta shot-type-avoid' }, h('b', { text: 'Не бери: ' }), type.avoid),
    ))))
  }

  const idea = String(shot.idea !== undefined ? shot.idea : (shot.prompt || '')).trim()
  api('/api/shot-suggest', {
    method: 'POST',
    body: JSON.stringify({ idea, duration: shot.duration ?? null, block: shot.block || '', limit: 3 }),
  }).then((result) => {
    const suggestions = Array.isArray(result.suggestions) ? result.suggestions : []
    const list = h('div', { class: 'shot-hint-list' },
      suggestions.map((item) => h('button', {
        type: 'button', class: `shot-hint ${item.id === shot.shotType ? 'selected' : ''}`,
        onclick: () => choose(item.id),
      },
      h('strong', { text: item.title }),
      h('span', { text: item.reason }))))
    const note = idea
      ? h('span', { class: 'muted small', text: 'По описанию, длительности и блоку. Это подсказка — выбрать можно любой.' })
      : h('span', { class: 'muted small', text: 'Описание пустое — подсказка пока по длительности. Заполни «Как я представляю», и она станет точнее.' })
    hintBox.replaceChildren(
      h('div', { class: 'shot-hints-title', text: 'Подсказка для этого кадра' }),
      list,
      note,
    )
  }).catch(() => {
    hintBox.replaceChildren(h('span', { class: 'muted small', text: 'Подсказка не загрузилась — выбери ракурс глазами.' }))
  })

  renderTabs()
  renderGrid()

  const footerStatus = h('span', { class: 'muted small', text: current ? `Выбран: ${current.title}` : 'Ракурс не выбран' })

  overlay.appendChild(h('div', { class: 'modal modal-wide shot-picker' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: `Ракурс — кадр #${shot.id} «${shot.title || 'без названия'}»` }),
        h('p', { class: 'muted small', text: 'Живые схемы: видно, как камера снимает и что попадает в вертикальный кадр.' })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    hintBox,
    tabs,
    grid,
    h('div', { class: 'modal-actions shot-picker-foot' },
      footerStatus,
      h('button', { class: 'btn', type: 'button', text: 'Без ракурса', onclick: () => choose(null) }),
      h('button', { class: 'btn ghost', type: 'button', text: 'Отмена', onclick: close })),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
}
