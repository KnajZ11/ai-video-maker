// Библиотека ассетов проекта: фото, видео, звук и документы из папки проекта.

import { h, mediaUrl } from './lib.js'

const KIND_LABEL = { all: 'Все', image: 'Фото', video: 'Видео', audio: 'Звук', doc: 'Документы' }
const GLYPH = { image: 'IMG', video: 'VIDEO', audio: 'AUDIO', doc: 'DOC' }

function fmtBytes(bytes) {
  const n = Number(bytes)
  if (!Number.isFinite(n)) return '—'
  if (n < 1024) return `${n} Б`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} КБ`
  return `${(n / 1024 / 1024).toFixed(1)} МБ`
}

function openAssetPreview(asset) {
  const overlay = h('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': `Материал: ${asset.name}` })
  const close = () => {
    document.removeEventListener('keydown', onKey)
    overlay.remove()
  }
  const onKey = (event) => { if (event.key === 'Escape') close() }
  const url = mediaUrl(asset.rel)
  let preview
  if (asset.kind === 'image') preview = h('img', { class: 'asset-preview-img', src: url, alt: asset.name, loading: 'lazy' })
  else if (asset.kind === 'video') preview = h('video', { class: 'asset-preview-media', src: url, controls: 'controls', playsinline: 'playsinline', preload: 'metadata' })
  else if (asset.kind === 'audio') preview = h('audio', { class: 'asset-preview-media', src: url, controls: 'controls', preload: 'metadata' })
  else preview = h('div', { class: 'notice', text: 'Документ откроется в новой вкладке браузера.' })
  overlay.appendChild(h('div', { class: 'modal modal-mid asset-modal' },
    h('div', { class: 'modal-head' },
      h('div', {},
        h('h3', { text: asset.name }),
        h('p', { class: 'muted small', text: `${asset.path} · ${fmtBytes(asset.bytes)}` })),
      h('button', { class: 'btn ghost', type: 'button', text: 'Закрыть', onclick: close })),
    h('div', { class: 'asset-preview' }, preview),
    h('div', { class: 'modal-actions' },
      h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener', text: 'Открыть отдельно' }),
      h('button', { class: 'btn primary', type: 'button', text: 'Понятно', onclick: close })),
  ))
  overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) close() })
  document.addEventListener('keydown', onKey)
  document.body.appendChild(overlay)
  overlay.querySelector('.btn.primary')?.focus()
}

export function assetsCard(project) {
  const assets = Array.isArray(project.assets) ? project.assets : []
  const counts = { all: assets.length, image: 0, video: 0, audio: 0, doc: 0 }
  for (const asset of assets) if (counts[asset.kind] !== undefined) counts[asset.kind] += 1
  let activeKind = 'all'
  const grid = h('div', { class: 'asset-grid' })
  const tabs = h('div', { class: 'asset-tabs', role: 'group', 'aria-label': 'Фильтр материалов' })

  const renderGrid = () => {
    const shown = assets.filter((asset) => activeKind === 'all' || asset.kind === activeKind)
    tabs.replaceChildren(...Object.entries(KIND_LABEL).map(([kind, label]) => h('button', {
      type: 'button', class: `asset-tab ${kind === activeKind ? 'active' : ''}`,
      'aria-pressed': kind === activeKind ? 'true' : 'false',
      text: `${label} · ${counts[kind] || 0}`,
      onclick: () => { activeKind = kind; renderGrid() },
    })))
    grid.replaceChildren(...(shown.length ? shown.map((asset) => h('button', {
      type: 'button', class: `asset-tile asset-${asset.kind}`, title: asset.path,
      'aria-label': `Открыть материал ${asset.name}`, onclick: () => openAssetPreview(asset),
    },
    asset.kind === 'image'
      ? h('img', { class: 'asset-thumb', src: mediaUrl(asset.rel), alt: '', loading: 'lazy' })
      : h('span', { class: 'asset-glyph', text: asset.ext.replace('.', '').toUpperCase() || GLYPH[asset.kind] }),
    h('span', { class: 'asset-name', text: asset.name }),
    )) : [h('div', { class: 'empty asset-empty', text: 'В этой группе пока нет материалов.' })]))
  }
  renderGrid()
  return h('div', { class: 'card assets-card', id: 'project-assets' },
    h('div', { class: 'section-row' },
      h('span', { class: 'field-title', text: 'Материалы проекта' }),
      h('span', { class: 'muted small', text: `${assets.length} файл(ов) · из папки проекта` })),
    tabs,
    grid,
  )
}
