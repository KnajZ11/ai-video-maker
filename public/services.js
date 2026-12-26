// Клиентские помощники услуг ИИ-видео: каталог из /api/project, бюджет генераций и подсказки.

import { state } from './state.js'

export function servicesOf(project) {
  return Array.isArray(project?.services) ? project.services : []
}

export function currentService(project) {
  return servicesOf(project).find((service) => service.id === project?.service) || null
}

export function servicePresets(project) {
  const service = currentService(project)
  return Array.isArray(service?.presets) && service.presets.length ? service.presets : [20, 40, 60]
}

export function serviceBudgetFor(service, targetDuration) {
  if (!service) return null
  if (Array.isArray(service.budgetTiers) && service.budgetTiers.length) {
    const duration = Number(targetDuration)
    const valid = Number.isFinite(duration) && duration > 0
    const tier = (valid && service.budgetTiers.find((item) => duration <= item.upTo))
      || service.budgetTiers.find((item) => item.upTo === service.defaultDuration)
      || service.budgetTiers[0]
    return { images: tier.images, clips: tier.clips, upTo: tier.upTo }
  }
  return service.budget ? { images: service.budget.images, clips: service.budget.clips, upTo: null } : null
}

export function servicePlanFor(project, targetDuration) {
  const service = currentService(project)
  if (!service) return null
  const budget = serviceBudgetFor(service, targetDuration)
  const shots = Array.isArray(project?.shots) ? project.shots : []
  const count = shots.length
  const planned = { images: service.planMode === 'photos' ? 0 : count, clips: count }
  const over = {
    images: Math.max(0, planned.images - budget.images),
    clips: Math.max(0, planned.clips - budget.clips),
  }
  return { service, budget, planned, over, within: over.images === 0 && over.clips === 0, shots: count }
}

export function serviceDescription(service) {
  if (!service) {
    return 'Выбери услугу из прайса — покажу формат, что входит, бюджет генераций и как не тратить лишние запросы.'
  }
  return `${service.summary} Формат: ${service.format}.`
}

function plural(n, one, few, many) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

export function serviceBudgetText(project, targetDuration) {
  const plan = servicePlanFor(project, targetDuration ?? project?.targetDuration)
  if (!plan) return ''
  const { service, budget, planned, over, within, shots } = plan
  const images = budget.images === 0
    ? '0 мастер-кадров (фото клиента)'
    : `до ${budget.images} ${plural(budget.images, 'мастер-кадра', 'мастер-кадров', 'мастер-кадров')}`
  const plannedImages = `${planned.images} ${plural(planned.images, 'мастер-кадр', 'мастер-кадра', 'мастер-кадров')}`
  const tier = budget.upTo ? ` · расчёт на ${budget.upTo} с` : ''
  const result = within
    ? 'в пределах бюджета'
    : `сверх бюджета: −${over.images} ${plural(over.images, 'мастер-кадр', 'мастер-кадра', 'мастер-кадров')}, −${over.clips} видео — часть кадров сделай локально (графика, титры, фото, 2.5D)`
  return `Бюджет генераций: ${images} + до ${budget.clips} ИИ-видео${tier}. Сейчас кадров ${shots}: если все через ИИ — ${plannedImages} + ${planned.clips} ИИ-видео; ${result}.`
}

export function refreshServiceBudget() {
  if (!state.project) return
  const node = document.getElementById('service-budget')
  if (!node) return
  const text = serviceBudgetText(state.project, state.targetDraft ?? state.project.targetDuration)
  node.textContent = text
  const plan = servicePlanFor(state.project, state.targetDraft ?? state.project.targetDuration)
  node.classList.toggle('over', Boolean(plan && !plan.within))
}
