// Модалка «Черновик агенту»: заявка на идею/заготовку под название проекта.

import { h, api } from './lib.js'

export function openDraftModal({ project, onSave, onCreated }) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Черновик агенту' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const errorBox = h('div', { class: 'small', role: 'alert' })
  const note = h('textarea', {
    id: 'draft-note', rows: 4, maxlength: '1500',
    placeholder: 'Что придумать: например, «вторая серия про кота, юмор, по лору; кот на рации — придумать гэг»',
  })
  const createButton = h('button', {
    class: 'btn primary', type: 'button', id: 'create-draft', text: 'Создать заявку',
    onclick: async () => {
      createButton.disabled = true
      errorBox.replaceChildren()
      try {
        await onSave()
        const result = await api('/api/draft-request?rel=' + encodeURIComponent(project.rel), {
          method: 'POST', body: JSON.stringify({ note: note.value }),
        })
        close()
        await onCreated(result)
      } catch (error) {
        errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
        createButton.disabled = false
      }
    },
  })
  overlay.appendChild(h('div', { class: 'modal modal-mid' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: 'Черновик агенту' }),
        h('p', { class: 'muted small', text: `${project.project || project.rel} · кадров: ${project.shots.length}` })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('p', { class: 'task-warning', text: 'Текущие правки сохранятся. В папке проекта появится файл задания «Черновик» с названием, пожеланиями и текущими кадрами; статусы кадров не меняются. AI Video Maker сам агенту ничего не отправляет — я заберу заявку, когда ты скажешь в чате «Забери черновик из AI Video Maker».' }),
    h('label', { class: 'field' },
      h('span', { class: 'field-title', text: 'Пожелания (необязательно)' }),
      note),
    errorBox,
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: close }),
      createButton),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  note.focus()
}
