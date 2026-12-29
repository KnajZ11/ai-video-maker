// Карточка одного кадра: описание своими словами с фото, блок, промпты мастер-кадра и оживления.

import { h, uploadPhoto, uploadFile, mediaUrl } from './lib.js'
import { openShotPicker } from './shot-picker.js'
import { openIdeaHelp } from './idea-help.js'

export const STATUSES = ['идея', 'в работе', 'черновик', 'принято', 'брак', 'готов']
export const BLOCKS = ['превыю', 'часть 1', 'часть 2', 'часть 3']
const PHOTO_MAX_BYTES = 8 * 1024 * 1024
const FILE_MAX_BYTES = 25 * 1024 * 1024
const FILE_ACCEPT = '.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.mp4,.mov,.webm,.mkv,.pdf,.txt,.docx,.doc,audio/*,video/*'

function withCurrent(options, current) {
  return current && !options.includes(current) ? [...options, current] : options
}

function comboField(label, options, rawValue, placeholder, onChange) {
  const current = rawValue ?? ''
  const isCustom = current !== '' && !options.includes(current)
  const customInput = h('input', {
    type: 'text', class: 'combo-custom', value: isCustom ? current : '', placeholder, 'aria-label': label,
    oninput: (event) => onChange(event.target.value),
  })
  const customWrap = h('div', { class: `combo-custom-wrap ${isCustom ? '' : 'hidden'}` }, customInput)
  const select = h('select', {
    onchange: (event) => {
      const custom = event.target.value === '__custom'
      customWrap.classList.toggle('hidden', !custom)
      if (custom) {
        if (customInput.value === '') customInput.value = current
        onChange(customInput.value)
        customInput.focus()
      } else {
        onChange(event.target.value)
      }
    },
  },
  h('option', { value: '', selected: current === '' && !isCustom, text: 'не задано' }),
  ...options.map((name) => h('option', { value: name, selected: name === current, text: name })),
  h('option', { value: '__custom', selected: isCustom, text: 'своё значение…' }))
  return h('label', { class: 'field' }, label, h('div', { class: 'combo' }, select, customWrap))
}

function shotPhotos(shot) {
  return Array.isArray(shot.photos) ? shot.photos : []
}

function shotFiles(shot) {
  return Array.isArray(shot.files) ? shot.files : []
}

function photoBlock(shot, projectRel, onPhotosChange, onFilesChange) {
  const photos = shotPhotos(shot)
  const strip = h('div', { class: `photo-strip ${photos.length ? '' : 'hidden'}` },
    photos.map((photo, index) => {
      const rel = `${projectRel}/${photo}`.replace(/\\/g, '/')
      const url = mediaUrl(rel)
      return h('figure', { class: 'photo-tile' },
        h('a', { href: url, target: '_blank', rel: 'noopener', title: 'Открыть фото' },
          h('img', { src: url, alt: `Фото к кадру #${shot.id}`, loading: 'lazy' })),
        h('button', {
          type: 'button', class: 'photo-remove', title: 'Убрать фото из кадра (файл останется в папке)', 'aria-label': 'Убрать фото',
          text: '×',
          onclick: () => {
            shot.photos = shotPhotos(shot).filter((_, i) => i !== index)
            onPhotosChange('Фото убрано из кадра — нажми «Сохранить». Файл остался в папке «референсы».')
          },
        }),
      )
    }))

  const attachments = shotFiles(shot)
  const fileList = h('div', { class: `file-list ${attachments.length ? '' : 'hidden'}` },
    attachments.map((filePath, index) => {
      const rel = `${projectRel}/${filePath}`.replace(/\\/g, '/')
      const name = filePath.split('/').pop()
      const ext = (name.match(/\.([A-Za-z0-9]+)$/) || [])[1] || 'файл'
      return h('div', { class: 'file-row' },
        h('span', { class: 'file-ext', text: ext.toUpperCase() }),
        h('a', { class: 'file-link', href: mediaUrl(rel), target: '_blank', rel: 'noopener', title: 'Открыть файл', text: name }),
        h('button', {
          type: 'button', class: 'file-remove', title: 'Убрать файл из кадра (файл останется в папке)', 'aria-label': 'Убрать файл',
          text: '×',
          onclick: () => {
            shot.files = shotFiles(shot).filter((_, i) => i !== index)
            onFilesChange('Файл убран из кадра — нажми «Сохранить». Файл остался в папке «референсы».')
          },
        }),
      )
    }))

  const photoInput = h('input', {
    type: 'file', class: 'photo-input hidden', 'aria-label': 'Добавить фото к кадру', accept: 'image/png,image/jpeg,image/webp,image/gif', multiple: true,
    onchange: async (event) => {
      const files = [...event.target.files]
      if (!files.length) return
      const button = event.target.closest('.photo-box')?.querySelector('.photo-add')
      if (button) button.disabled = true
      let added = 0
      for (const file of files) {
        if (file.size > PHOTO_MAX_BYTES) {
          window.alert(`«${file.name}» больше 8 МБ — уменьши размер.`)
          continue
        }
        try {
          const photo = await uploadPhoto(projectRel, String(shot.id), file)
          shot.photos = [...shotPhotos(shot), photo]
          added += 1
        } catch (error) {
          window.alert(error.message)
        }
      }
      if (added > 0) onPhotosChange('Фото добавлено к кадру — нажми «Сохранить», чтобы закрепить.')
      else if (button) button.disabled = false
    },
  })

  const fileInput = h('input', {
    type: 'file', class: 'photo-input hidden', 'aria-label': 'Добавить файл к кадру', accept: FILE_ACCEPT, multiple: true,
    onchange: async (event) => {
      const files = [...event.target.files]
      if (!files.length) return
      const button = event.target.closest('.photo-box')?.querySelector('.file-add')
      if (button) button.disabled = true
      let added = 0
      for (const file of files) {
        if (file.size > FILE_MAX_BYTES) {
          window.alert(`«${file.name}» больше 25 МБ — уменьши или обрежь.`)
          continue
        }
        try {
          const saved = await uploadFile(projectRel, String(shot.id), file)
          shot.files = [...shotFiles(shot), saved]
          added += 1
        } catch (error) {
          window.alert(error.message)
        }
      }
      if (added > 0) onFilesChange('Файл добавлен к кадру — нажми «Сохранить», чтобы закрепить.')
      else if (button) button.disabled = false
    },
  })

  return h('div', { class: 'photo-box' },
    strip,
    fileList,
    h('div', { class: 'photo-controls' },
      h('button', { type: 'button', class: 'btn photo-add', text: '+ Добавить фото', onclick: () => photoInput.click() }),
      photoInput,
      h('button', { type: 'button', class: 'btn photo-add file-add', text: '+ Добавить файл', onclick: () => fileInput.click() }),
      fileInput,
      h('span', { class: 'muted small', text: 'Фото PNG/JPG/WEBP/GIF до 8 МБ. Файлы: аудио, видео, PDF/TXT/DOCX до 25 МБ — звук двигателя, речь, референсы.' }),
    ),
  )
}

function readinessChecks(shot) {
  const idea = Boolean(String(shot.idea ?? shot.prompt ?? '').trim())
  const angle = Boolean(shot.shotType)
  const prompts = Boolean(shot.promptFrame || shot.prompt) && Boolean(shot.promptVideo)
  return [['о', 'описание', idea], ['р', 'ракурс', angle], ['п', 'промпты', prompts]]
}

function readyDots(shot) {
  return h('div', { class: 'shot-ready', title: 'Готовность кадра: описание, ракурс, промпты' },
    ...readinessChecks(shot).map(([letter, label, ok]) => h('span', {
      class: `ready-dot ${ok ? 'ok' : ''}`, title: `${label}: ${ok ? 'есть' : 'нет'}`, 'aria-label': `${label}: ${ok ? 'есть' : 'нет'}`, text: letter,
    })))
}

function promptSection(title, text, emptyText) {
  const copyButton = text
    ? h('button', {
        class: 'btn small ghost copy-prompt', type: 'button', text: 'Скопировать', title: `Скопировать: ${title}`,
        onclick: async (event) => {
          event.preventDefault()
          const button = event.currentTarget
          try {
            await navigator.clipboard.writeText(text)
            button.textContent = 'Скопировано'
            window.setTimeout(() => { button.textContent = 'Скопировать' }, 1400)
          } catch {
            window.alert('Не удалось скопировать — раскрой текст и выдели вручную.')
          }
        },
      })
    : null
  return h('details', { class: 'prompt-details' },
    h('summary', { text: text ? title : `${title} — ещё не собран` }),
    text
      ? h('div', { class: 'prompt-body' },
          copyButton,
          h('div', { class: 'prompt-text', text }),
        )
      : h('div', { class: 'prompt-empty', text: emptyText }),
  )
}

export function renderShotCard(shot, index, { onChange, onDelete, onMoveUp = null, onMoveDown = null, showMove = false, reviewCount = 0, onReviews = null, onPhotosChange, onFilesChange, projectRel, showExtra = false, shotTypes = [], shotTypeGroups = [], onSave }) {
  const titleInput = h('input', {
    type: 'text', value: shot.title || '', placeholder: 'Название кадра', 'aria-label': 'Название кадра',
    oninput: (event) => { shot.title = event.target.value; onChange() },
  })
  const durationInput = h('input', {
    type: 'number', min: '0.1', step: '0.1', value: shot.duration ?? '', title: 'Длительность, с',
    'aria-label': 'Длительность кадра, секунды',
    oninput: (event) => { shot.duration = event.target.value === '' ? null : Number(event.target.value); onChange() },
  })
  const status = h('select', { title: 'Статус кадра', 'aria-label': 'Статус кадра', onchange: (event) => { shot.status = event.target.value; onChange() } },
    withCurrent(STATUSES, shot.status || 'идея').map((name) =>
      h('option', { value: name, selected: name === (shot.status || 'идея'), text: name })))
  const ideaText = shot.idea !== undefined ? shot.idea : (shot.prompt || '')
  const ideaArea = h('textarea', {
    class: 'idea-input', 'aria-label': 'Как я представляю кадр',
    placeholder: 'Своими словами: что в кадре, кто что делает, что происходит. Промпт для генерации соберу я.',
    oninput: (event) => { shot.idea = event.target.value; onChange() },
  }, ideaText)

  const typeInfo = () => (shotTypes || []).find((type) => type.id === shot.shotType) || null
  const pickType = () => openShotPicker({
    shot, shotTypes, groups: shotTypeGroups,
    onSelect: (id) => {
      if (id) shot.shotType = id
      else delete shot.shotType
      renderTypeRow()
      onChange()
    },
  })
  const typeRow = h('div', { class: 'shot-type-row' })
  const renderTypeRow = () => {
    const info = typeInfo()
    const parts = [
      h('span', { class: 'field-title', text: 'Ракурс' }),
      h('span', { class: 'shot-type-spacer' }),
      h('button', { class: 'btn small', type: 'button', text: info ? 'Изменить ракурс' : 'Выбрать ракурс', onclick: pickType }),
      info ? h('button', {
        class: 'btn small ghost', type: 'button', text: '×', title: 'Убрать ракурс', 'aria-label': 'Убрать ракурс',
        onclick: () => { delete shot.shotType; renderTypeRow(); onChange() },
      }) : null,
      info
        ? h('span', { class: 'shot-type-chip' }, h('strong', { text: info.title }), h('span', { text: ` — ${info.short} · объектив ${info.lens}` }))
        : h('span', { class: 'shot-type-chip muted', text: 'не выбран — подскажу по описанию и длительности' }),
    ]
    typeRow.replaceChildren(...parts.filter(Boolean))
  }
  renderTypeRow()

  const ideaBlock = h('div', { class: 'field idea-field' },
    h('div', { class: 'field-head' },
      h('span', { class: 'field-title', text: 'Как я представляю' }),
      h('span', { class: 'field-hint', text: 'своими словами — промпт соберу я' }),
      h('button', {
        class: 'btn small idea-help', type: 'button', text: 'Доработать',
        title: 'Добавить недостающие детали или попросить агента переписать',
        onclick: () => openIdeaHelp({
          shot, shotType: typeInfo(), projectRel,
          onApply: (text) => { shot.idea = text; ideaArea.value = text; onChange() },
          onSave,
        }),
      }),
    ),
    ideaArea,
    typeRow,
    h('label', { class: 'field ends-field' },
      h('span', { class: 'field-title', text: 'Финальный кадр (ENDS ON)' }),
      h('input', {
        type: 'text', class: 'ends-input', value: shot.endsOn || '', maxlength: '1000',
        placeholder: 'чем заканчивается кадр: например, машина скрывается за поворотом',
        oninput: (event) => { shot.endsOn = event.target.value; onChange() },
      }),
    ),
    photoBlock(shot, projectRel, onPhotosChange, onFilesChange),
  )
  const frameText = shot.promptFrame || shot.prompt || ''
  const boardText = shot.promptBoard || ''
  const videoText = shot.promptVideo || ''
  const promptsBlock = h('div', { class: 'prompt-list' },
    promptSection('Мастер-кадр (картинка)', frameText, 'Я соберу промпт мастер-кадра из твоего описания и фото. Здесь он появится после сборки.'),
    promptSection('Раскадровка плана (лист фаз)', boardText, 'Собирается для стилей без Blender: большой ключевой кадр + 3–5 панелей фаз одного движения. Для Blender вместо листа — полный превиз.'),
    promptSection('Оживление (видео)', videoText, 'Я соберу промпт оживления из твоего описания. Здесь он появится после сборки.'),
  )

  const extraFields = []
  if (showExtra || 'block' in shot) {
    extraFields.push(comboField('Блок', BLOCKS, shot.block, 'свой блок', (value) => { shot.block = value; onChange() }))
  }

  const refsParts = []
  if (Array.isArray(shot.refs) && shot.refs.length) refsParts.push(`референсы: ${shot.refs.join(', ')}`)

  return h('article', { class: 'card shot-card', 'data-shot-id': String(shot.id) },
    h('div', { class: 'shot-head' },
      h('div', { class: 'shot-left' },
        h('span', { class: 'shot-id', text: `#${shot.id}` }),
        h('div', { class: 'shot-title' }, titleInput),
        readyDots(shot),
      ),
      h('div', { class: 'shot-nums' },
        onReviews ? h('button', {
          class: `btn small ghost review-btn ${reviewCount ? 'has-open' : ''}`, type: 'button',
          text: reviewCount ? `Ревью · ${reviewCount}` : 'Ревью', title: 'Заметки ревью по кадру',
          'aria-label': `Ревью кадра #${shot.id}${reviewCount ? `, открытых: ${reviewCount}` : ''}`, onclick: onReviews,
        }) : null,
        durationInput,
        status,
        showMove ? h('div', { class: 'shot-move', role: 'group', 'aria-label': 'Порядок кадра' },
          h('button', {
            class: 'btn small ghost move-btn', type: 'button', text: '↑', title: 'Переместить кадр выше',
            'aria-label': 'Переместить кадр выше', disabled: !onMoveUp, onclick: onMoveUp,
          }),
          h('button', {
            class: 'btn small ghost move-btn', type: 'button', text: '↓', title: 'Переместить кадр ниже',
            'aria-label': 'Переместить кадр ниже', disabled: !onMoveDown, onclick: onMoveDown,
          }),
        ) : null,
        h('button', { class: 'btn danger', type: 'button', text: 'Удалить', onclick: onDelete }),
      ),
    ),
    extraFields.length ? h('div', { class: 'shot-extra' }, h('div', { class: 'shot-grid' }, extraFields)) : null,
    ideaBlock,
    promptsBlock,
    refsParts.length ? h('div', { class: 'shot-meta', text: refsParts.join(' · ') }) : null,
  )
}
