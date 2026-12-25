// Поле «выбери из списка или введи своё»: текстовый ввод + кнопка со списком подсказок.

import { h } from './lib.js'

export function createCombo({ options, value, placeholder = '', ariaLabel = '', onChange }) {
  const input = h('input', {
    type: 'text', class: 'combo-input', value: value ?? '', placeholder, autocomplete: 'off',
    role: 'combobox', 'aria-expanded': 'false', 'aria-label': ariaLabel || null,
  })
  const toggle = h('button', { type: 'button', class: 'combo-toggle', tabindex: '-1', 'aria-label': 'Открыть список' })
  const menu = h('div', { class: 'combo-menu hidden', role: 'listbox' })
  const root = h('div', { class: 'combo' }, input, toggle, menu)
  let isOpen = false
  let active = -1
  let shown = []

  const close = () => {
    if (!isOpen) return
    isOpen = false
    active = -1
    root.classList.remove('open')
    menu.classList.add('hidden')
    input.setAttribute('aria-expanded', 'false')
  }

  const renderMenu = (filtered) => {
    const query = filtered ? input.value.trim().toLowerCase() : ''
    shown = query ? options.filter((item) => item.toLowerCase().includes(query)) : [...options]
    const items = shown.map((item, index) => h('div', {
      class: `combo-option ${item === input.value ? 'selected' : ''} ${index === active ? 'active' : ''}`,
      role: 'option', 'aria-selected': item === input.value ? 'true' : 'false',
      onmouseenter: () => { active = index; highlight() },
      onclick: () => choose(item),
    }, item))
    menu.replaceChildren(...(items.length ? items : [h('div', { class: 'combo-empty', text: 'Своё значение — можно оставить как есть' })]))
  }

  const highlight = () => {
    [...menu.children].forEach((node, index) => node.classList?.toggle('active', index === active))
    menu.children[active]?.scrollIntoView?.({ block: 'nearest' })
  }

  const open = (filtered = false) => {
    if (!isOpen) {
      isOpen = true
      root.classList.add('open')
      menu.classList.remove('hidden')
      input.setAttribute('aria-expanded', 'true')
    }
    renderMenu(filtered)
    if (active >= shown.length) active = -1
  }

  const choose = (item) => {
    input.value = item
    onChange(item)
    close()
    input.focus()
  }

  const onDocDown = (event) => {
    if (!root.isConnected) {
      document.removeEventListener('pointerdown', onDocDown, true)
      return
    }
    if (!root.contains(event.target)) close()
  }
  document.addEventListener('pointerdown', onDocDown, true)

  input.addEventListener('focus', () => open(false))
  input.addEventListener('input', () => {
    onChange(input.value)
    active = -1
    open(true)
  })
  input.addEventListener('blur', () => { window.setTimeout(close, 120) })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) open(false)
      if (!shown.length) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      active = (active + step + shown.length) % shown.length
      highlight()
    } else if (event.key === 'Enter' && isOpen && active >= 0 && shown[active]) {
      event.preventDefault()
      choose(shown[active])
    } else if (event.key === 'Escape') {
      close()
    }
  })
  toggle.addEventListener('click', () => {
    if (isOpen) close()
    else { input.focus(); open(false) }
  })
  return root
}

export function withComboBox(label, options, value, placeholder, onChange) {
  return h('div', { class: 'field' },
    h('span', { class: 'field-label', text: label }),
    createCombo({ options, value, placeholder, ariaLabel: label, onChange }),
  )
}
