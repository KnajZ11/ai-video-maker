// Ревью-заметки по кадру: просмотр, добавление, закрытие и удаление заметок.

import { h, api, fmtTime, askConfirm } from './lib.js'

const ROLE = { owner: 'владелец', agent: 'агент', pult: 'AI Video Maker' }

export function openShotReviews({ project, shot, onData }) {
  const shotKey = String(shot.id)
  let notes = (project.reviews || []).filter((note) => String(note.shotId) === shotKey)
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Ревью кадра #${shot.id}` })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const errorBox = h('div', { class: 'small', role: 'alert' })
  const listBox = h('div', { class: 'review-list' })
  const textarea = h('textarea', {
    id: 'review-text', rows: 3, maxlength: '1000',
    placeholder: 'Что поправить или проверить в кадре? Например: «логотип не перекрывать рукой», «свет теплее»…',
    'aria-label': 'Новая заметка ревью',
  })
  const meta = h('p', { class: 'muted small' })
  const addButton = h('button', { class: 'btn primary', type: 'button', text: 'Добавить заметку', onclick: add })
  const setNotes = (all) => {
    notes = (Array.isArray(all) ? all : []).filter((note) => String(note.shotId) === shotKey)
    if (onData) onData(all || [])
  }
  const render = () => {
    meta.textContent = `${shot.title || 'без названия'} · ${notes.filter((note) => !note.resolved).length} открытых, ${notes.filter((note) => note.resolved).length} закрытых`
    listBox.replaceChildren(...(notes.length ? notes.map((note) => h('div', { class: `review-note ${note.resolved ? 'resolved' : ''}` },
      h('div', { class: 'review-meta' },
        h('span', { class: `tag ${note.resolved ? '' : 'task'}`, text: note.resolved ? 'закрыто' : 'открыто' }),
        h('span', { class: 'muted small', text: `${ROLE[note.actor] || note.actor || '—'} · ${fmtTime(note.at)}` })),
      h('div', { class: 'review-text', text: note.text }),
      h('div', { class: 'review-actions' },
        h('button', { class: 'btn small', type: 'button', text: note.resolved ? 'Вернуть в работу' : 'Закрыть', onclick: () => toggle(note) }),
        h('button', { class: 'btn small ghost', type: 'button', text: 'Удалить', onclick: () => remove(note) })),
    )) : [h('div', { class: 'empty', text: 'Заметок пока нет. Напиши, что поправить в кадре, — агент или владелец увидит это здесь.' })]))
  }
  async function add() {
    const text = textarea.value.trim()
    errorBox.replaceChildren()
    if (!text) { errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: 'Напиши заметку перед добавлением.' })); return }
    addButton.disabled = true
    try {
      const result = await api('/api/reviews?rel=' + encodeURIComponent(project.rel), {
        method: 'POST', body: JSON.stringify({ shotId: shot.id, text }),
      })
      textarea.value = ''
      setNotes(result.notes)
      render()
    } catch (error) {
      errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
    } finally {
      addButton.disabled = false
    }
  }
  async function toggle(note) {
    errorBox.replaceChildren()
    try {
      const result = await api('/api/reviews?rel=' + encodeURIComponent(project.rel), {
        method: 'PATCH', body: JSON.stringify({ id: note.id, resolved: !note.resolved }),
      })
      setNotes(result.notes)
      render()
    } catch (error) {
      errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
    }
  }
  async function remove(note) {
    const ok = await askConfirm({ title: 'Удалить заметку ревью?', text: 'Заметка исчезнет из ревью кадра; шот-лист не изменится.', confirmText: 'Удалить заметку' })
    if (!ok) return
    errorBox.replaceChildren()
    try {
      const result = await api('/api/reviews?rel=' + encodeURIComponent(project.rel) + '&id=' + encodeURIComponent(note.id), { method: 'DELETE' })
      setNotes(result.notes)
      render()
    } catch (error) {
      errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
    }
  }
  render()
  overlay.appendChild(h('div', { class: 'modal modal-mid review-modal' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: `Ревью — кадр #${shot.id}` }),
        meta),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    listBox,
    h('div', { class: 'review-add' },
      h('label', { class: 'field' }, h('span', { class: 'field-title', text: 'Новая заметка' }), textarea),
      errorBox),
    h('div', { class: 'modal-actions' },
      h('span', { class: 'muted small', text: 'Заметки хранятся в ревью.json рядом с шот-листом.' }),
      h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: close }),
      addButton),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  textarea.focus()
}
