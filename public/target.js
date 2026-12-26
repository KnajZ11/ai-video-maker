// Цель по общей длительности: выбор из списка/своя, панель управления и сводка с прогрессом.

import { state } from './state.js'
import { h, fmtSec } from './lib.js'
import { servicePresets, refreshServiceBudget, servicePlanFor } from './services.js'

function targetPresets() {
  return servicePresets(state.project)
}

export function currentTotal() {
  if (!state.project) return { count: 0, total: 0 }
  let total = 0
  for (const shot of state.project.shots) {
    const duration = Number(shot.duration)
    if (Number.isFinite(duration) && duration > 0) total += duration
  }
  return { count: state.project.shots.length, total: Math.round(total * 100) / 100 }
}

export function targetFromControls() {
  const select = document.getElementById('target-select')
  if (!select) return state.targetDraft
  if (select.value === '') return null
  if (select.value === 'custom') {
    const raw = document.getElementById('target-custom')?.value ?? ''
    const value = Number(raw)
    return raw !== '' && Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : null
  }
  return Number(select.value)
}

export function targetPanel({ onFit, onChange }) {
  const target = state.targetDraft
  const presets = targetPresets()
  const isCustom = target !== null && !presets.includes(target)
  const customInput = h('input', {
    id: 'target-custom', type: 'number', min: '0.5', max: '600', step: '0.1',
    value: isCustom ? target : '', placeholder: 'например, 53.1',
    oninput: () => { state.targetDraft = targetFromControls(); onChange(); updateSummary() },
  })
  const customWrap = h('label', { class: `field ${isCustom ? '' : 'hidden'}` }, 'Своя цель, с', customInput)
  const select = h('select', {
    id: 'target-select',
    onchange: () => {
      const custom = select.value === 'custom'
      customWrap.classList.toggle('hidden', !custom)
      if (custom) {
        if (state.targetDraft !== null && presets.includes(state.targetDraft)) customInput.value = String(currentTotal().total || '')
        else if (customInput.value === '' && state.targetDraft !== null) customInput.value = String(state.targetDraft)
        customInput.focus()
      }
      state.targetDraft = targetFromControls()
      onChange()
      updateSummary()
    },
  },
  h('option', { value: '', selected: target === null, text: 'не задана' }),
  ...presets.map((value) => h('option', { value: String(value), selected: target === value, text: `${value} с` })),
  h('option', { value: 'custom', selected: isCustom, text: 'своя…' }))

  const mode = h('select', { id: 'fit-mode' }, [
    h('option', { value: 'proportional', text: 'Пропорционально' }),
    h('option', { value: 'evenly', text: 'Поровну' }),
  ])
  const fitButton = h('button', { class: 'btn', type: 'button', id: 'fit-btn', text: 'Подогнать под цель', onclick: onFit })
  return h('div', { class: 'target-panel' },
    h('label', { class: 'field' }, 'Общая длительность', select),
    customWrap,
    h('label', { class: 'field' }, 'Как подгонять', mode),
    fitButton,
  )
}

export function updateSummary() {
  const node = document.getElementById('project-summary')
  if (!node || !state.project) return
  const { count, total } = currentTotal()
  const target = targetFromControls()
  const diff = target === null ? null : Math.round((total - target) * 100) / 100
  const match = diff !== null && Math.abs(diff) < 0.05
  const chips = [
    h('span', { class: 'chip', text: `кадров ${count}` }),
    h('span', { class: 'chip', text: `длина ${fmtSec(total)} с` }),
  ]
  if (target !== null) {
    chips.push(h('span', { class: `chip ${match ? 'ok' : 'warn'}`, text: match ? `цель ${fmtSec(target)} с · совпадает` : `цель ${fmtSec(target)} с · ${diff > 0 ? '+' : ''}${fmtSec(diff)} с` }))
  }
  const plan = servicePlanFor(state.project, target)
  if (plan) {
    const plannedTotal = plan.planned.images + plan.planned.clips
    const budgetTotal = plan.budget.images + plan.budget.clips
    chips.push(h('span', {
      class: `chip ${plan.within ? 'ok' : 'fail'}`,
      title: `Мастер-кадры + ИИ-видео: план ${plan.planned.images} + ${plan.planned.clips}, бюджет ${plan.budget.images} + ${plan.budget.clips}`,
      text: `ИИ-генерации ${plannedTotal} из ${budgetTotal}`,
    }))
  }
  node.replaceChildren(...chips)
  refreshServiceBudget()

  const bar = document.getElementById('target-progress')
  const fill = document.getElementById('target-fill')
  const note = document.getElementById('target-note')
  const fitButton = document.getElementById('fit-btn')
  if (fitButton) fitButton.disabled = target === null || count === 0
  if (!bar || !fill) return
  if (target === null || target <= 0) {
    bar.classList.add('hidden')
    if (note) note.textContent = ''
    return
  }
  bar.classList.remove('hidden')
  fill.style.width = `${Math.min(100, Math.max(0, (total / target) * 100))}%`
  fill.classList.toggle('over', total > target + 0.05)
  fill.classList.toggle('done', match)
  if (note) {
    note.textContent = match
      ? 'Сумма кадров совпадает с целью.'
      : total > target
        ? `Сумма больше цели на ${fmtSec(diff)} с — подгони кадры или измени цель.`
        : `Сумма меньше цели на ${fmtSec(-diff)} с — подгони кадры или измени цель.`
  }
}
