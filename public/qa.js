// Экран «Приёмка файла»: техпроверка доставленного видео и контактный лист.

import { state, setActiveNav, confirmLeave } from './state.js'
import { h, api, fmtSize, markSymbol } from './lib.js'

export async function showQa() {
  if (!(await confirmLeave())) return
  state.dirty = false
  state.view = 'qa'
  setActiveNav('qa')
  document.getElementById('app').replaceChildren(h('p', { class: 'muted', text: 'Загружаю список видео…' }))
  try {
    const data = await api('/api/videos')
    state.videos = data.videos || []
    renderQa()
  } catch (error) {
    document.getElementById('app').replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
  }
}

function renderQa() {
  const select = h('select', { id: 'qa-file' },
    state.videos.map((v) => h('option', { value: v.rel, selected: state.qa?.rel === v.rel, text: `${v.rel} — ${fmtSize(v.sizeBytes)}` })))
  const form = state.videos.length
    ? h('div', { class: 'card stack' },
        h('label', { class: 'field' }, 'Видеофайл в «ИИ -контент» (свежие сверху)', select),
        h('div', { class: 'row' },
          h('button', { class: 'btn primary', id: 'qa-run', text: 'Проверить', onclick: () => runQa(select.value) }),
          h('span', { class: 'muted small', text: 'Техпроверка: кадр, fps, кодеки, цвет, faststart, длительность, громкость и пик, контактный лист.' }),
        ))
    : h('div', { class: 'notice warn', text: 'В папке «ИИ -контент» не найдено mp4/mov/mkv/webm. Экспортируй ролик в папку экспорт и обнови страницу.' })
  const resultBox = h('div', { id: 'qa-result', role: 'status', 'aria-live': 'polite' })
  document.getElementById('app').replaceChildren(h('div', { class: 'stack' },
    h('div', {},
      h('h1', { text: 'Приёмка файла' }),
      h('p', { class: 'muted', text: 'Проверяется доставленный файл, а не проект. После техпроверки всё равно смотреть глазами: vision-check.' }),
    ),
    form,
    resultBox,
  ))
  if (state.qa) renderQaResult(resultBox, state.qa)
}

async function runQa(rel) {
  const box = document.getElementById('qa-result')
  const button = document.getElementById('qa-run')
  if (!rel) return
  if (button) button.disabled = true
  box.replaceChildren(h('div', { class: 'notice', text: 'Проверяю: ffprobe, громкость, faststart, контактный лист… Это может занять несколько секунд.' }))
  try {
    const result = await api('/api/qa', { method: 'POST', body: JSON.stringify({ rel }) })
    state.qa = result
    renderQaResult(box, result)
  } catch (error) {
    box.replaceChildren(h('div', { class: 'notice fail error-box', text: error.message }))
  } finally {
    if (button) button.disabled = false
  }
}

function checksTable(checks) {
  return h('table', { class: 'check-table' },
    h('tbody', {}, checks.map((check) => h('tr', { class: check.status },
      h('td', { class: 'mark', text: markSymbol(check.status) }),
      h('td', {}, h('div', { text: check.label }), h('div', { class: 'muted small', text: check.detail })),
      h('td', { class: 'state', text: check.status === 'ok' ? 'ок' : check.status === 'warn' ? 'предупреждение' : 'ошибка' }),
    ))),
  )
}

function infoList(result) {
  const info = result.info || {}
  return h('dl', { class: 'kv' },
    h('dt', { text: 'Файл' }), h('dd', { text: result.rel }),
    h('dt', { text: 'Размер' }), h('dd', { text: fmtSize(result.sizeBytes) }),
    h('dt', { text: 'Длительность' }), h('dd', { text: info.duration ? `${info.duration.toFixed(2)} с` : '—' }),
    h('dt', { text: 'Видео' }), h('dd', { text: `${info.video || '—'} · ${info.pixFmt || '—'} · ${info.width || '—'}×${info.height || '—'} · ${info.fps ? info.fps.toFixed(2) : '—'} fps` }),
    h('dt', { text: 'Цвет' }), h('dd', { text: info.color || '—' }),
    h('dt', { text: 'Звук' }), h('dd', { text: info.audio || '—' }),
    h('dt', { text: 'Битрейт' }), h('dd', { text: info.bitrate ? `${(info.bitrate / 1e6).toFixed(2)} Мбит/с` : '—' }),
  )
}

function sheetsBlock(result) {
  if (result.sheets?.error) {
    return h('div', { class: 'notice warn', text: `Контактный лист не собрался: ${result.sheets.error}` })
  }
  if (!result.sheets?.files?.length) return null
  return h('div', { class: 'stack' },
    h('h2', { text: `Контактный лист (${result.sheets.files.length} лист.)` }),
    h('p', { class: 'muted small', text: '2 кадра в секунду. Смотреть ритм и провалы; края склеек, первый/последний кадр и мелкий текст проверять отдельно в полном размере.' }),
    h('div', { class: 'sheets' }, result.sheets.files.map((name) => {
      const url = `/cache/${result.sheets.dir}/${name}`
      return h('a', { href: url, target: '_blank', rel: 'noopener' }, h('img', { src: url, alt: `Контактный лист ${name}`, loading: 'lazy' }))
    })),
  )
}

function renderQaResult(container, result) {
  const s = result.summary
  const verdictClass = s.fail ? 'fail' : s.warn ? 'warn' : 'ok'
  const verdictText = s.fail
    ? `Технически не проходит: ошибок ${s.fail}, предупреждений ${s.warn}, ок ${s.ok}.`
    : s.warn ? `Технически годен с предупреждениями (${s.warn}); ошибок нет.` : 'Технически годен: все проверки пройдены.'
  container.replaceChildren(h('div', { class: 'stack' },
    h('div', { class: `notice ${verdictClass}`, text: verdictText }),
    h('div', { class: 'card' }, checksTable(result.checks), infoList(result)),
    sheetsBlock(result),
  ))
}
