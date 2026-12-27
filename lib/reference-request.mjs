// Заявка агенту «Разбор референса»: файл в задания\ с просьбой разобрать видео по таймкодам.
// Шот-лист и статусы кадров не меняет — только сохраняет запрос и подсказки.

import { existsSync, statSync } from 'node:fs'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist } from './shotlist.mjs'
import { listProjectAssets } from './assets.mjs'
import { humanStamp, fileStamp, writeTaskFile } from './agent-task.mjs'

const TASKS_DIR = 'задания'
const TITLE = 'Разбор референса'
const MAX_NOTE = 1500
const MAX_REF = 300
const VIDEO_RE = /\.(mp4|mov|webm|mkv)$/i

function cleanRef(projectAbs, raw) {
  const value = raw === undefined || raw === null ? '' : String(raw).trim()
  if (!value) return ''
  if (value.length > MAX_REF) throw new ValidationError(`референс: путь или ссылка — до ${MAX_REF} символов`)
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new ValidationError('референс: управляющие символы не допускаются')
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value)
      if (!/^https?:$/.test(url.protocol)) throw new Error('protocol')
    } catch {
      throw new ValidationError('референс: ссылка должна быть http(s)')
    }
    return value
  }
  const normalized = value.replace(/\\/g, '/')
  if (normalized.includes('..')) throw new ValidationError('референс: путь не должен выходить из папки проекта')
  const abs = resolveInside(projectAbs, normalized, 'референс')
  if (!existsSync(abs) || !statSync(abs).isFile()) throw new ValidationError('референс: файл не найден в папке проекта')
  if (!VIDEO_RE.test(abs)) throw new ValidationError('референс: нужен видеофайл mp4, mov, webm или mkv')
  return normalized
}

function shotLine(shot) {
  const parts = [`- #${shot.id} — ${shot.title || 'без названия'} · ${Number(shot.duration) || '—'} с`]
  if (shot.status) parts.push(shot.status)
  if (shot.shotType) parts.push(`ракурс: ${shot.shotType}`)
  let line = parts.join(' · ')
  const idea = String(shot.idea ?? shot.prompt ?? '').trim()
  if (idea) line += ` — ${idea.slice(0, 140)}${idea.length > 140 ? '…' : ''}`
  return line
}

function buildReferenceText({ data, rel, ref, note, videos, shots, createdAtHuman }) {
  const lines = []
  lines.push(`# Заявка агенту — ${TITLE}`, '')
  lines.push(`- **Проект:** ${data.project || rel}`)
  lines.push(`- **Папка проекта:** ${rel}`)
  lines.push(`- **Тип задания:** ${TITLE}`)
  lines.push('- **Статус:** ждёт агента')
  lines.push(`- **Создано:** ${createdAtHuman} (AI Video Maker)`)
  lines.push(`- **Референс:** ${ref || '— не указан: возьми видео из папки проекта или уточни у владельца —'}`)
  lines.push(`- **Кадров в шот-листе сейчас:** ${shots.length}`)
  lines.push('')
  lines.push('## Что сделать')
  lines.push('- Разобрать референс по таймкодам, а не «на глаз»: измерить длительность/fps/формат (ffprobe), посмотреть без звука и со звуком, взять 8–12 контрольных кадров (один контактный лист).')
  lines.push('- Заполнить одну таблицу: `№ | t0–t1 | длина | план/ракурс | движение камеры | действие | свет/палитра | звук | титры/текст | природа (съёмка/AI/код — гипотеза)`.')
  lines.push('- Посчитать ритм: средняя длина плана, число планов на 10 с, резы на бит, где меняется крупность/ракурс; выделить хук и финал.')
  lines.push('- Записать рецепт под наш ролик: что повторяем (структура, ритм, крупность, свет, звук), что делаем локально (Blender-превиз, титры, графика, монтаж), что требует ИИ-генераций и по какому бюджету; чего не копируем (чужое видео, музыка, лица, бренды).')
  lines.push('- Предложить перенос в `шотлист.json`: кадр → длительность → ракурс из нашего каталога (`shotType`) → описание (`idea`) → `endsOn` → что генерировать. **Шот-лист и статусы без «ок» владельца не менять.**')
  lines.push('- Файл разбора сохранить как `разбор-референса.md` в папке проекта (или вернуть текстом, если запись не нужна).')
  lines.push('- Платные генерации и установки не запускать без отдельного ответа владельца о бюджете; чужие ролики не скачивать. Догадки помечать `[не проверено]`.')
  lines.push('')
  lines.push('## Пожелания владельца', '')
  lines.push(note || '— не заполнено —', '')
  if (videos.length) {
    lines.push('## Видео в папке проекта', '')
    for (const video of videos) {
      lines.push(`- \`${video.path}\` — ${video.name} (${Math.max(1, Math.round(video.bytes / 1024))} КБ, изменён ${String(video.mtime).slice(0, 10)})`)
    }
    lines.push('')
  }
  lines.push('## Кадры шот-листа сейчас', '')
  if (shots.length) {
    for (const shot of shots.slice(0, 60)) lines.push(shotLine(shot))
    if (shots.length > 60) lines.push(`- … и ещё ${shots.length - 60} кадр(ов)`)
  } else {
    lines.push('— кадров пока нет —')
  }
  lines.push('')
  return lines.join('\n')
}

export function createReferenceRequest(root, rel, body = {}) {
  const note = body?.note === undefined || body?.note === null ? '' : String(body.note).trim()
  if (note.length > MAX_NOTE) throw new ValidationError(`пожелания к разбору — до ${MAX_NOTE} символов`)
  const projectAbs = resolveInside(root, rel, 'проект')
  if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const ref = cleanRef(projectAbs, body?.ref)
  const { data } = readShotlist(projectAbs)
  const shots = Array.isArray(data.shots) ? data.shots : []
  const videos = listProjectAssets(root, rel).assets.filter((asset) => asset.kind === 'video').slice(0, 12)
  const now = new Date()
  const taskText = buildReferenceText({ data, rel, ref, note, videos, shots, createdAtHuman: humanStamp(now) })
  const filename = writeTaskFile(projectAbs, fileStamp(now), TITLE, taskText)
  return { ok: true, file: `${TASKS_DIR}/${filename}`, title: TITLE, ref, taskText }
}
