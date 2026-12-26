// Мелкие помощники интерфейса: DOM без innerHTML, запросы к своему API, формат чисел.

export function appendChildren(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    if (Array.isArray(child)) appendChildren(node, child)
    else if (child instanceof Node) node.appendChild(child)
    else node.appendChild(document.createTextNode(String(child)))
  }
}

export function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key === 'value') node.value = value
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, String(value))
  }
  appendChildren(node, children)
  return node
}

export async function api(path, options = {}) {
  const { headers: extraHeaders, ...rest } = options
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(extraHeaders || {}) }
  const init = { ...rest, headers: Object.keys(headers).length ? headers : undefined }
  const res = await fetch(path, init)
  let data = null
  try { data = await res.json() } catch { data = null }
  if (!res.ok) {
    const error = new Error(data?.error || `Ошибка ${res.status}`)
    error.status = res.status
    error.data = data
    throw error
  }
  return data
}

export function fmtTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fmtSec(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return String(Math.round(n * 100) / 100)
}

export function fmtSize(bytes) {
  if (!Number.isFinite(bytes)) return '—'
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}

export async function uploadPhoto(projectRel, shotId, file) {
  const url = `/api/photos?rel=${encodeURIComponent(projectRel)}&shot=${encodeURIComponent(shotId)}&name=${encodeURIComponent(file.name || 'фото')}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  let data = null
  try { data = await res.json() } catch { data = null }
  if (!res.ok) throw new Error(data?.error || `Ошибка загрузки фото (${res.status})`)
  return data.photo
}

export async function uploadFile(projectRel, shotId, file) {
  const url = `/api/files?rel=${encodeURIComponent(projectRel)}&shot=${encodeURIComponent(shotId)}&name=${encodeURIComponent(file.name || 'файл')}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  })
  let data = null
  try { data = await res.json() } catch { data = null }
  if (!res.ok) throw new Error(data?.error || `Ошибка загрузки файла (${res.status})`)
  return data.file
}

export function mediaUrl(relPath) {
  return '/api/media?rel=' + encodeURIComponent(relPath)
}

export function showError(container, error) {
  container.replaceChildren(h('div', { class: 'notice fail error-box', role: 'alert', text: error.message || String(error) }))
}

export function markSymbol(status) {
  return status === 'ok' ? '✓' : status === 'warn' ? '!' : '×'
}

export function showPlanModal({ title, subtitle, planText, planFile }) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'План сборки' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const copyButton = h('button', {
    class: 'btn', type: 'button', text: 'Скопировать всё',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(planText)
        copyButton.textContent = 'Скопировано'
        window.setTimeout(() => { copyButton.textContent = 'Скопировать всё' }, 1500)
      } catch {
        copyButton.textContent = 'Не удалось скопировать'
      }
    },
  })
  overlay.appendChild(h('div', { class: 'modal modal-wide' },
    h('div', { class: 'modal-head' },
      h('div', {}, h('h3', { text: title }), h('p', { class: 'muted small', text: subtitle })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close }),
    ),
    h('pre', { class: 'plan-pre', text: planText }),
    h('div', { class: 'modal-actions' },
      h('span', { class: 'muted small', text: `Сохранено в ${planFile}` }),
      copyButton,
      h('button', { class: 'btn primary', type: 'button', text: 'Понятно', onclick: close }),
    ),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  overlay.querySelector('.btn.primary')?.focus()
}

export function askConfirm({ title, text, confirmText = 'Удалить', cancelText = 'Отмена', danger = true }) {
  return new Promise((resolve) => {
    const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Подтверждение' })
    const close = (value) => {
      document.removeEventListener('keydown', onKey)
      overlay.remove()
      resolve(value)
    }
    const onKey = (event) => { if (event.key === 'Escape') close(false) }
    const cancelButton = h('button', { class: 'btn', type: 'button', text: cancelText, onclick: () => close(false) })
    const okButton = h('button', { class: `btn ${danger ? 'danger-solid' : 'primary'}`, type: 'button', text: confirmText, onclick: () => close(true) })
    overlay.appendChild(h('div', { class: 'modal' },
      h('h3', { text: title }),
      h('p', { text }),
      h('div', { class: 'modal-actions' }, cancelButton, okButton),
    ))
    overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close(false) })
    document.addEventListener('keydown', onKey)
    document.body.appendChild(overlay)
    cancelButton.focus()
  })
}

export function askConflict({ message, updatedAt }) {
  return new Promise((resolve) => {
    const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Файл уже изменился' })
    const close = (value) => {
      document.removeEventListener('keydown', onKey)
      overlay.remove()
      resolve(value)
    }
    const onKey = (event) => { if (event.key === 'Escape') close(null) }
    overlay.appendChild(h('div', { class: 'modal modal-wide conflict-modal' },
      h('h3', { text: 'Файл уже изменился' }),
      h('p', { text: message || 'Пока карточка была открыта, шот-лист изменился — возможно, его правил агент или другое окно.' }),
      h('p', { class: 'muted small', text: `Версия на диске: ${fmtTime(updatedAt)}. Твои несохранённые правки ещё в форме — выбери, что делать.` }),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: () => close(null) }),
        h('button', { class: 'btn', type: 'button', text: 'Загрузить с диска', onclick: () => close('reload') }),
        h('button', { class: 'btn danger-solid', type: 'button', text: 'Перезаписать своей', onclick: () => close('overwrite') }),
      ),
    ))
    overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close(null) })
    document.addEventListener('keydown', onKey)
    document.body.appendChild(overlay)
    overlay.querySelector('button')?.focus()
  })
}
