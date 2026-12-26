// Журнал фактических генераций: карточка расхода и модалка записи.

import { h, api, fmtTime, askConfirm } from './lib.js'
import { servicePlanFor } from './services.js'
import { targetFromControls } from './target.js'

const KIND_LABEL = { image: 'мастер-кадр', video: 'ИИ-видео', audio: 'звук', other: 'другое' }

function emptySummary() {
  return { images: 0, videos: 0, audio: 0, other: 0, total: 0, tokens: 0 }
}

function openGenerationModal(project, ctx) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Записать генерацию' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const errorBox = h('div', { class: 'small', role: 'alert' })
  const shotSelect = h('select', { id: 'gen-shot', 'aria-label': 'Кадр' },
    h('option', { value: '', text: 'без кадра' }),
    ...(project.shots || []).map((shot) => h('option', { value: String(shot.id), text: `#${shot.id} — ${shot.title || 'без названия'}` })))
  const kindSelect = h('select', { id: 'gen-kind', 'aria-label': 'Тип генерации' },
    Object.entries(KIND_LABEL).map(([value, label]) => h('option', { value, text: label })))
  const modelInput = h('input', { id: 'gen-model', type: 'text', maxlength: '80', placeholder: 'Seedance, Kling, Suno…', 'aria-label': 'Модель или сервис' })
  const tokensInput = h('input', { id: 'gen-tokens', type: 'number', min: '0', step: '1', placeholder: 'необязательно', 'aria-label': 'Токены' })
  const noteInput = h('input', { id: 'gen-note', type: 'text', maxlength: '400', placeholder: 'что генерировали, результат', 'aria-label': 'Заметка' })
  const submit = h('button', { class: 'btn primary', type: 'button', text: 'Записать', onclick: async () => {
    submit.disabled = true
    errorBox.replaceChildren()
    try {
      const result = await api('/api/generations?rel=' + encodeURIComponent(project.rel), {
        method: 'POST',
        body: JSON.stringify({
          shotId: shotSelect.value || null, kind: kindSelect.value, model: modelInput.value,
          tokens: tokensInput.value === '' ? null : Number(tokensInput.value), note: noteInput.value,
        }),
      })
      close()
      ctx.onData(result)
    } catch (error) {
      errorBox.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
      submit.disabled = false
    }
  } })
  overlay.appendChild(h('div', { class: 'modal modal-mid' },
    h('div', { class: 'modal-head' },
      h('div', {}, h('h3', { text: 'Записать генерацию' }), h('p', { class: 'muted small', text: `${project.project || project.rel} · факт расхода` })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('p', { class: 'task-warning', text: 'Одна запись = один фактический запрос к ИИ (картинка, видео, звук). Бюджет в шапке сравнивает мастер-кадры и ИИ-видео с лимитом услуги.' }),
    h('div', { class: 'shot-grid' },
      h('label', { class: 'field' }, 'Кадр', shotSelect),
      h('label', { class: 'field' }, 'Тип', kindSelect),
      h('label', { class: 'field' }, 'Модель / сервис', modelInput),
      h('label', { class: 'field' }, 'Токены', tokensInput)),
    h('label', { class: 'field' }, 'Заметка', noteInput),
    errorBox,
    h('div', { class: 'modal-actions' },
      h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: close }),
      submit),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  modelInput.focus()
}

export function generationsCard(project, ctx = {}) {
  const journal = project.generations && typeof project.generations === 'object' ? project.generations : {}
  const summary = journal.summary || emptySummary()
  const entries = Array.isArray(journal.entries) ? journal.entries : []
  const plan = servicePlanFor(project, targetFromControls())
  const over = Boolean(plan && (summary.images > plan.budget.images || summary.videos > plan.budget.clips))
  const budget = plan ? ` из ${plan.budget.images}` : ''
  const budgetVideo = plan ? ` из ${plan.budget.clips}` : ''
  const usage = `мастер-кадры ${summary.images}${budget} · ИИ-видео ${summary.videos}${budgetVideo} · звук ${summary.audio} · токены ${summary.tokens}`
  return h('div', { class: 'card generations-card', id: 'project-generations' },
    h('div', { class: 'section-row' },
      h('span', { class: 'field-title', text: 'Фактические генерации' }),
      h('button', { class: 'btn small', type: 'button', id: 'add-generation', text: '+ Записать', onclick: () => openGenerationModal(project, ctx) })),
    h('div', { class: `generation-usage ${over ? 'over' : ''}`, text: `${usage}${over ? ' · сверх бюджета' : ''}` }),
    entries.length ? h('div', { class: 'generation-list' }, entries.slice(0, 6).map((entry) => h('div', { class: 'generation-row' },
      h('div', { class: 'generation-main' },
        h('span', { class: 'generation-kind', text: `${KIND_LABEL[entry.kind] || entry.kind}${entry.shotId ? ` · #${entry.shotId}` : ''}` }),
        h('span', { class: 'muted small', text: `${entry.model ? `${entry.model} · ` : ''}${Number.isFinite(entry.tokens) ? `${entry.tokens} ток. · ` : ''}${fmtTime(entry.at)}${entry.note ? ` · ${entry.note}` : ''}` })),
      h('button', {
        class: 'btn small ghost generation-remove', type: 'button', text: '×',
        'aria-label': `Удалить запись генерации${entry.model ? ' ' + entry.model : ''}`, title: 'Удалить запись',
        onclick: async () => {
          const ok = await askConfirm({ title: 'Удалить запись генерации?', text: 'Запись исчезнет из журнала факта, шот-лист не изменится.', confirmText: 'Удалить запись' })
          if (!ok) return
          try {
            const result = await api('/api/generations?rel=' + encodeURIComponent(project.rel) + '&id=' + encodeURIComponent(entry.id), { method: 'DELETE' })
            ctx.onData(result)
          } catch (error) {
            window.alert(error.message)
          }
        },
      }),
    ))) : h('div', { class: 'muted small', text: 'Пока пусто: записывай сюда реальные ИИ-запросы, чтобы видеть расход и не выходить за бюджет.' }),
  )
}
