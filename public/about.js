// Окно «О приложении»: версия, разработчик и плитки-ссылки на Instagram.

import { h, api } from './lib.js'

const INSTAGRAM = [
  { handle: '@andreiradivilko', url: 'https://www.instagram.com/andreiradivilko/', caption: 'Instagram · автор' },
  { handle: '@wild_cat_works', url: 'https://www.instagram.com/wild_cat_works/', caption: 'Instagram · студия' },
]

let appInfo = null

function fmtDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''))
  return match ? `${match[3]}.${match[2]}.${match[1]}` : ''
}

function updateSidebarVersion() {
  const node = document.getElementById('app-version')
  if (!node) return
  if (!appInfo?.version) {
    node.textContent = 'v—'
    return
  }
  node.textContent = `v${appInfo.version}`
  const button = document.getElementById('open-about')
  const updated = fmtDate(appInfo.updated)
  if (button && updated) button.title = `Обновлено ${updated}`
}

export async function loadAppInfo() {
  try {
    const info = await api('/api/health')
    if (info?.version) appInfo = info
  } catch { /* сервер недоступен — в кнопке останется прочерк */ }
  updateSidebarVersion()
  return appInfo
}

function svgNode(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  return node
}

function instagramIcon() {
  const svg = svgNode('svg', {
    viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })
  svg.appendChild(svgNode('rect', { x: 3, y: 3, width: 18, height: 18, rx: 5 }))
  svg.appendChild(svgNode('circle', { cx: 12, cy: 12, r: 4 }))
  svg.appendChild(svgNode('circle', { cx: 17.5, cy: 6.5, r: 1, fill: 'currentColor', stroke: 'none' }))
  return svg
}

export async function openAboutModal() {
  const previousFocus = document.activeElement
  if (!appInfo) await loadAppInfo()
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'О приложении' })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
    const back = previousFocus && previousFocus !== document.body ? previousFocus : document.getElementById('open-about')
    if (back && typeof back.focus === 'function') back.focus({ preventScroll: true })
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const versionText = appInfo?.version ? `v${appInfo.version}` : 'недоступна'
  const updatedText = fmtDate(appInfo?.updated)
  const doneButton = h('button', { class: 'btn primary', type: 'button', text: 'Понятно', onclick: close })
  const tiles = INSTAGRAM.map((item) => h('a', {
    class: 'about-tile', href: item.url, target: '_blank', rel: 'noopener noreferrer',
    'aria-label': `Instagram ${item.handle}`,
  },
  h('span', { class: 'about-tile-icon', 'aria-hidden': 'true' }, instagramIcon()),
  h('span', { class: 'about-tile-text' },
    h('strong', { text: item.handle }),
    h('span', { text: item.caption })),
  h('span', { class: 'about-tile-arrow', 'aria-hidden': 'true', text: '↗' })))
  overlay.appendChild(h('div', { class: 'modal modal-mid about-modal' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: 'О приложении' }),
        h('p', { class: 'muted small', text: 'AI Video Maker — локальная студия заказных видео' })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('div', { class: 'about-version-row' },
      h('div', {},
        h('span', { class: 'about-version-label', text: 'Версия' }),
        h('strong', { class: 'about-version-value', id: 'about-version', text: versionText })),
      updatedText ? h('span', { class: 'muted small', id: 'about-updated', text: `обновлено ${updatedText}` }) : null),
    h('p', { class: 'muted small about-note', text: 'Всё работает на этом компьютере: данные остаются в папке «ИИ -контент», в интернет приложение ничего не отправляет. Ссылки ниже откроются в браузере.' }),
    h('div', { class: 'about-links' }, tiles),
    h('div', { class: 'modal-actions about-actions' },
      h('span', { class: 'muted small about-dev', text: 'Разработчик: A. Radivilko · @wild_cat_works' }),
      doneButton)))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  doneButton.focus()
}

export function initAbout() {
  document.getElementById('open-about')?.addEventListener('click', () => { openAboutModal() })
  updateSidebarVersion()
  loadAppInfo()
}
