// Модальное окно «Задание агенту»: выбор 3D в Blender или мастер-кадров и создание файла задания.

import { h, api } from './lib.js'

export function openAgentTaskModal({ project, onSave, onCreated }) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Задание агенту' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const errorBox = h('div', { class: 'small', role: 'alert' })
  const buttons = []

  const choose = async (type) => {
    buttons.forEach((button) => { button.disabled = true })
    errorBox.replaceChildren()
    try {
      await onSave()
      const result = await api('/api/agent-task?rel=' + encodeURIComponent(project.rel), {
        method: 'POST', body: JSON.stringify({ type }),
      })
      close()
      await onCreated(result)
    } catch (error) {
      errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
      buttons.forEach((button) => { button.disabled = false })
    }
  }

  const service = (project.services || []).find((item) => item.id === project.service) || null
  const options = [
    ...(service ? [{
      type: 'service',
      title: `По услуге: ${service.code} · ${service.label}`,
      text: `Работать по рецепту услуги: локальный слой сначала, ИИ — только на утверждённые сцены в пределах бюджета (${service.durationsText}; ${service.format}).`,
    }] : []),
    { type: 'blender3d', title: '3D в Blender', text: 'Собрать сцену и болванку в Blender: камеры, движение, тайминг и playblast по кадрам шот-листа.' },
    { type: 'master-frames', title: 'Мастер-кадры', text: 'Сделать мастер-кадр-раскадровку (большой ключевой кадр + 3–5 панелей фаз), отдельные чистые старт и финал для Keyframes по промптам мастер-кадра, раскадровки плана и оживления.' },
  ]
  const optionCards = options.map((option) => {
    const button = h('button', { class: 'btn primary', type: 'button', text: `Создать: ${option.title}`, onclick: () => choose(option.type) })
    buttons.push(button)
    return h('div', { class: 'task-option' },
      h('h4', { text: option.title }),
      h('p', { text: option.text }),
      h('div', {}, button),
    )
  })

  overlay.appendChild(h('div', { class: 'modal modal-mid' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: 'Задание агенту' }),
        h('p', { class: 'muted small', text: `${project.project || project.rel} · кадров: ${project.shots.length}${service ? ` · ${service.code} · ${service.label}` : ''}` }),
      ),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close }),
    ),
    h('p', { class: 'task-warning', text: 'Текущие правки сохранятся. В папке проекта появится файл задания со списком кадров, промптами, фото и файлами; все кадры получат статус «в работе».' }),
    h('div', { class: 'task-options' }, optionCards),
    errorBox,
    h('div', { class: 'modal-actions' },
      h('span', { class: 'muted small', text: 'Задание забираю я, когда ты скажешь в чате.' }),
      h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: close }),
    ),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
}
