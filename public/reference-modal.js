// Модалка «Разбор референса»: заявка агенту разобрать видео-пример по таймкодам.

import { h, api } from './lib.js'

export function openReferenceModal({ project, onSave, onCreated }) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Разбор референса' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const errorBox = h('div', { class: 'small', role: 'alert' })
  const videos = (project.assets || []).filter((asset) => asset.kind === 'video').slice(0, 24)
  const datalist = h('datalist', { id: 'ref-videos' }, ...videos.map((asset) => h('option', { value: asset.path })))
  const ref = h('input', {
    id: 'ref-source', type: 'text', list: 'ref-videos', maxlength: '300', autocomplete: 'off',
    placeholder: videos.length ? videos[0].path : 'референсы/пример.mp4 или ссылка https://…',
    'aria-label': 'Видео-референс в папке проекта или ссылка',
  })
  const note = h('textarea', {
    id: 'ref-note', rows: 4, maxlength: '1500',
    placeholder: 'Что важно разобрать: ритм и резы, свет, крупность, звук, что повторить под наш ролик…',
    'aria-label': 'Пожелания к разбору',
  })
  const createButton = h('button', {
    class: 'btn primary', type: 'button', id: 'create-reference', text: 'Создать заявку',
    onclick: async () => {
      createButton.disabled = true
      errorBox.replaceChildren()
      try {
        await onSave()
        const result = await api('/api/reference-request?rel=' + encodeURIComponent(project.rel), {
          method: 'POST', body: JSON.stringify({ ref: ref.value, note: note.value }),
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
        h('h3', { text: 'Разбор референса' }),
        h('p', { class: 'muted small', text: `${project.project || project.rel} · кадров: ${(project.shots || []).length} · видео в проекте: ${videos.length}` })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('p', { class: 'task-warning', text: 'Текущие правки сохранятся. В папке проекта появится заявка «Разбор референса»: агент измерит таймкоды, ритм, камеру, свет и звук, напишет рецепт и предложит кадры. Шот-лист и статусы кадров не меняются; AI Video Maker сам агенту ничего не отправляет.' }),
    h('div', { class: 'stack' },
      h('label', { class: 'field' },
        h('span', { class: 'field-title', text: 'Видео-референс в папке проекта или ссылка (необязательно)' }),
        ref, datalist),
      h('label', { class: 'field' },
        h('span', { class: 'field-title', text: 'Пожелания к разбору (необязательно)' }),
        note),
      errorBox),
    h('div', { class: 'modal-actions' },
      h('span', { class: 'muted small', text: 'Скажи в чате: «Забери разбор референса из AI Video Maker».' }),
      h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: close }),
      createButton),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  ref.focus()
}
