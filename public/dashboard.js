// Экран «Проекты и заказы»: список проектов и заказов, создание и мягкое удаление заказа.

import { state, setActiveNav } from './state.js'
import { h, api, fmtSec, fmtTime, showError, askConfirm } from './lib.js'
import { openProject } from './projects.js'
import { actorLabel } from './activity.js'

export async function showProjects() {
  state.view = 'projects'
  setActiveNav('projects')
  document.getElementById('app').replaceChildren(h('p', { class: 'muted', text: 'Загружаю проекты…' }))
  try {
    state.projects = await api('/api/projects')
    renderProjects()
  } catch (error) {
    showError(document.getElementById('app'), error)
  }
}

function suggestedOrderId() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-01`
}

function summaryChips(summary) {
  if (!summary) return [h('span', { class: 'chip fail', text: 'нет шот-листа' })]
  return [
    h('span', { class: 'chip', text: `кадров ${summary.count}` }),
    h('span', { class: 'chip', text: `длина ${fmtSec(summary.totalDuration)} с` }),
    ...Object.entries(summary.byStatus).map(([name, count]) => h('span', { class: 'chip', text: `${name}: ${count}` })),
  ]
}

async function deleteOrderItem(item) {
  const ok = await askConfirm({
    title: `Удалить заказ ${item.name}?`,
    text: 'Папка заказа переедет в Заказы\\.корзина — оттуда её можно вернуть вручную. Проекты и память не затрагиваются.',
    confirmText: 'Удалить заказ',
  })
  if (!ok) return
  try {
    await api('/api/orders?rel=' + encodeURIComponent(item.rel), { method: 'DELETE' })
    state.projects = await api('/api/projects')
    renderProjects()
  } catch (error) {
    window.alert(error.message)
  }
}

function projectCard(item) {
  const shot = item.shotlist
  const chips = shot?.ok
    ? summaryChips(shot.summary)
    : [h('span', { class: 'chip fail', text: shot?.error || 'шот-лист не читается' })]
  if (shot?.ok && shot.service) {
    const service = (state.projects?.services || []).find((item) => item.id === shot.service)
    chips.push(h('span', { class: 'chip', text: service ? `${service.code} · ${service.label}` : `услуга ${shot.service}` }))
  }
  if (shot?.ok && shot.agentTask && typeof shot.agentTask === 'object') {
    chips.push(h('span', { class: 'chip task', text: `задание: ${shot.agentTask.title || shot.agentTask.type} · ${shot.agentTask.status || 'в работе'}` }))
  }
  const actions = []
  if (shot?.ok) actions.push(h('button', { class: 'btn primary', text: 'Открыть', onclick: () => openProject(item.rel) }))
  if (item.rel.startsWith('Заказы/')) actions.push(h('button', { class: 'btn danger', text: 'Удалить', onclick: () => deleteOrderItem(item) }))
  return h('div', { class: 'card project-card' },
    h('div', { class: 'project-info' },
      h('div', { class: 'title-line' },
        h('h3', { text: item.title || item.name }),
        h('span', { class: `tag ${item.kind === 'order' ? 'order' : ''}`, text: item.kind === 'order' ? 'заказ' : 'проект' }),
      ),
      h('div', { class: 'meta', text: item.rel }),
      h('div', { class: 'chips' }, chips),
      shot?.ok && shot.updatedAt
        ? h('div', { class: 'meta last-edit-mini', text: shot.lastEdit ? `правка: ${actorLabel(shot.lastEdit.actor)} · ${fmtTime(shot.lastEdit.at)} · ${shot.lastEdit.summary}` : `файл обновлён ${fmtTime(shot.updatedAt)}` })
        : null,
    ),
    h('div', { class: 'actions' }, actions),
  )
}

function orderForm() {
  const idInput = h('input', { type: 'text', id: 'order-id', value: suggestedOrderId(), placeholder: '2026-12-20-01' })
  const titleInput = h('input', { type: 'text', id: 'order-title', placeholder: 'Кратко: клиент и суть ролика' })
  const services = state.projects?.services || []
  const serviceSelect = h('select', { id: 'order-service', 'aria-label': 'Услуга заказа' },
    h('option', { value: '', text: 'не выбрана' }),
    ...services.map((service) => h('option', { value: service.id, text: `${service.code} · ${service.label}` })))
  const errorBox = h('div', { class: 'small', role: 'alert' })
  const submit = h('button', { class: 'btn primary', type: 'submit', text: 'Создать заказ' })
  return h('form', {
    class: 'card stack',
    onsubmit: async (event) => {
      event.preventDefault()
      errorBox.replaceChildren()
      submit.disabled = true
      try {
        const created = await api('/api/orders', { method: 'POST', body: JSON.stringify({ id: idInput.value, title: titleInput.value, service: serviceSelect.value || null }) })
        state.orderFormOpen = false
        await openProject(created.rel)
      } catch (error) {
        errorBox.replaceChildren(h('span', { class: 'error-box', text: error.message }))
        submit.disabled = false
      }
    },
  },
  h('h3', { text: 'Новый заказ' }),
  h('p', { class: 'muted small', text: 'Создаст папку Заказы\\<ID> с шестью подпапками, README.md, план.md из шаблона и пустой шотлист.json; услуга даст шаблон и цель по умолчанию.' }),
  h('div', { class: 'shot-grid' },
    h('label', { class: 'field' }, 'ID заказа (латиница/цифры, например 2026-12-20-01)', idInput),
    h('label', { class: 'field' }, 'Название (необязательно)', titleInput),
    h('label', { class: 'field' }, 'Услуга из прайса (необязательно)', serviceSelect),
  ),
  h('div', { class: 'row' }, submit, h('button', { class: 'btn', type: 'button', text: 'Отмена', onclick: () => { state.orderFormOpen = false; renderProjects() } })),
  errorBox)
}

function renderProjects() {
  const data = state.projects || { projects: [], orders: [] }
  const header = h('div', { class: 'page-head' },
    h('div', {}, h('h1', { text: 'Проекты и заказы' }), h('p', { class: 'lead', text: 'Проекты — папки в корне «ИИ -контент»; заказы — в «Заказы\\<ID>». Здесь же создаётся новый заказ.' })),
    h('button', { class: 'btn primary', text: state.orderFormOpen ? 'Скрыть форму' : '+ Новый заказ', onclick: () => { state.orderFormOpen = !state.orderFormOpen; renderProjects() } }),
  )
  const projectList = data.projects.length
    ? h('div', { class: 'list' }, data.projects.map(projectCard))
    : h('div', { class: 'empty', text: 'Проектов с шот-листом не найдено.' })
  const orderList = data.orders.length
    ? h('div', { class: 'list' }, data.orders.map(projectCard))
    : h('div', { class: 'empty', text: 'Заказов пока нет. Нажмите «+ Новый заказ», чтобы создать первый.' })
  document.getElementById('app').replaceChildren(h('div', { class: 'stack' },
    header,
    state.orderFormOpen ? orderForm() : null,
    h('h2', { text: `Проекты · ${data.projects.length}` }), projectList,
    h('h2', { text: `Заказы · ${data.orders.length}` }), orderList,
  ))
}
