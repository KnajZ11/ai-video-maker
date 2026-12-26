// Лента правок проекта: кто менял (владелец, агент, AI Video Maker), что и когда.

import { h, api, fmtTime } from './lib.js'

const ACTOR = { owner: 'владелец', agent: 'агент', pult: 'AI Video Maker' }

export function actorLabel(actor) {
  return ACTOR[actor] || actor || '—'
}

export function editLine(edit) {
  if (!edit || typeof edit !== 'object') return ''
  return `${actorLabel(edit.actor)} · ${fmtTime(edit.at)} · ${edit.summary || ''}`
}

export async function openActivityModal(rel, title = '') {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Лента правок' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const list = h('div', { class: 'activity-list' }, h('p', { class: 'muted small', text: 'Загружаю журнал…' }))
  overlay.appendChild(h('div', { class: 'modal modal-wide activity-modal' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: `Лента правок${title ? ' — ' + title : ''}` }),
        h('p', { class: 'muted small', text: 'Новые сверху. Журнал хранится в папке проекта: журнал-правок.json.' })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    list,
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  try {
    const data = await api('/api/activity?rel=' + encodeURIComponent(rel))
    const events = Array.isArray(data.events) ? data.events : []
    if (!events.length) {
      list.replaceChildren(h('div', { class: 'empty', text: 'Пока пусто: сохрани проект или попроси агента поправить кадр.' }))
      return
    }
    list.replaceChildren(...events.map((event) => h('div', { class: 'activity-row' },
      h('div', { class: 'activity-meta' },
        h('span', { class: `tag actor ${event.actor || 'owner'}`, text: actorLabel(event.actor) }),
        h('span', { class: 'muted small', text: fmtTime(event.at) })),
      h('div', { class: 'activity-text', text: event.summary || '—' }),
    )))
  } catch (error) {
    list.replaceChildren(h('div', { class: 'notice fail', role: 'alert', text: error.message }))
  }
}
