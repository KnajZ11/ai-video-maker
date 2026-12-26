// Экспорт плана в Markdown/PDF и сохранение готового видео как примера.

import { h, api } from './lib.js'

export function openExportModal({ project }) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Экспорт плана' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const statusBox = h('div', { class: 'small export-status', role: 'status', 'aria-live': 'polite' })
  const mdButton = h('button', { class: 'btn', type: 'button', text: 'Markdown (.md)', onclick: () => download('md') })
  const pdfButton = h('button', { class: 'btn primary', type: 'button', text: 'PDF для печати', onclick: () => download('pdf') })
  const noteInput = h('input', {
    type: 'text', id: 'example-note', maxlength: '500',
    placeholder: 'Что важно в этом примере: стиль, ритм, находка…', 'aria-label': 'Заметка к примеру',
  })
  const exampleButton = h('button', { class: 'btn', type: 'button', text: 'Сохранить как пример', onclick: saveExample })
  const busyButtons = [mdButton, pdfButton, exampleButton]

  function setStatus(text, tone = '') {
    statusBox.replaceChildren(h('div', { class: `notice ${tone}`, text }))
  }

  async function download(format) {
    busyButtons.forEach((button) => { button.disabled = true })
    setStatus(format === 'pdf' ? 'Собираю PDF…' : 'Готовлю Markdown…')
    try {
      const res = await fetch('/api/export?rel=' + encodeURIComponent(project.rel) + '&format=' + format)
      if (!res.ok) {
        let data = null
        try { data = await res.json() } catch { data = null }
        throw new Error(data?.error || `Ошибка ${res.status}`)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = format === 'pdf' ? 'shotlist-plan.pdf' : 'shotlist-plan.md'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus(format === 'pdf' ? 'PDF скачан.' : 'Markdown скачан.', 'ok')
    } catch (error) {
      setStatus(error.message, 'fail')
    } finally {
      busyButtons.forEach((button) => { button.disabled = false })
    }
  }

  async function saveExample() {
    busyButtons.forEach((button) => { button.disabled = true })
    setStatus('Сохраняю пример…')
    try {
      const result = await api('/api/examples?rel=' + encodeURIComponent(project.rel), {
        method: 'POST', body: JSON.stringify({ note: noteInput.value }),
      })
      setStatus(`Пример сохранён: «${result.example.title}» — доступен на главной в разделе «Примеры видео».`, 'ok')
      noteInput.value = ''
    } catch (error) {
      setStatus(error.message, 'fail')
    } finally {
      busyButtons.forEach((button) => { button.disabled = false })
    }
  }

  overlay.appendChild(h('div', { class: 'modal modal-mid export-modal' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: 'Экспорт плана' }),
        h('p', { class: 'muted small', text: `${project.project || project.rel} · план кадров, ревью и генерации` })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('p', { class: 'task-warning', text: 'Markdown и PDF собираются локально из шот-листа, ревью и журнала генераций. PDF печатает Edge/Chrome в фоне, без сети.' }),
    h('div', { class: 'export-actions' }, mdButton, pdfButton),
    h('div', { class: 'export-example' },
      h('h4', { text: 'Готовое видео как пример' }),
      h('p', { class: 'muted small', text: 'Если в папке экспорт уже лежит готовый ролик, сохрани проект как пример: новый заказ по нему получит услугу, стиль, длительность и кадры со статусами «идея» — без повторных генераций.' }),
      noteInput,
      h('div', {}, exampleButton)),
    statusBox,
    h('div', { class: 'modal-actions' },
      h('span', { class: 'muted small', text: 'Файлы скачиваются в папку загрузок браузера.' }),
      h('button', { class: 'btn primary', type: 'button', text: 'Готово', onclick: close })),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  mdButton.focus()
}
