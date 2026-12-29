// Заявка агенту «доработать описание кадра»: файл в задания\ проекта, без правки статусов и шот-листа.

import { existsSync, statSync } from 'node:fs'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist } from './shotlist.mjs'
import { effectiveIdea } from './plan-builder.mjs'
import { getShotType, shotTypeLine } from './shot-types.mjs'
import { fileStamp, humanStamp, writeTaskFile } from './agent-task.mjs'

const TASKS_DIR = 'задания'
const TITLE = 'Доработка описаний'

function fmtSec(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '—'
  return String(Math.round(n * 100) / 100)
}

function buildRefineText({ data, rel, shot, createdAtHuman }) {
  const type = getShotType(shot.shotType)
  const photos = Array.isArray(shot.photos) ? shot.photos : []
  const files = Array.isArray(shot.files) ? shot.files : []
  const block = typeof shot.block === 'string' && shot.block.trim() ? ` · блок: ${shot.block.trim()}` : ''
  const lines = []
  lines.push(`# Задание агенту — ${TITLE}`, '')
  lines.push(`- **Проект:** ${data.project || rel}`)
  lines.push(`- **Папка проекта:** ${rel}`)
  lines.push(`- **Тип задания:** ${TITLE}`)
  lines.push('- **Статус:** ждёт агента')
  lines.push(`- **Создано:** ${createdAtHuman} (AI Video Maker)`)
  lines.push(`- **Кадр:** #${shot.id} — ${shot.title || 'без названия'} · ${fmtSec(shot.duration)} с${block}`)
  lines.push(`- **Шот-лист:** шотлист.json`)
  lines.push('')
  lines.push('## Что сделать')
  lines.push('- Переписать «Как я представляю» полнее и живее, сохранив факты владельца: что в кадре, действие, место, свет, детали.')
  lines.push('- Не выдумывать того, чего нет в описании, фото и референсах; если чего-то не хватает — спросить владельца или пометить.')
  lines.push('- Собрать `promptFrame`, `promptBoard` (для стилей без Blender) и `promptVideo` под выбранный ракурс и стиль; длительность, статус и блок кадра не менять.')
  lines.push('- Записать правки в `шотлист.json` (прежняя версия уйдёт в `.bak`), затем сообщить владельцу, что изменено.')
  lines.push('- Платные генерации не запускать без отдельного ответа владельца о бюджете.')
  lines.push('')
  lines.push('## Сейчас', '')
  lines.push(`- **Ракурс:** ${type ? shotTypeLine(type) : 'не выбран'}`)
  lines.push(`- **Как я представляю:** ${effectiveIdea(shot) || '— не заполнено —'}`)
  lines.push(`- **Промпт мастер-кадра:** ${shot.promptFrame || shot.prompt || '— не собран —'}`)
  if (typeof shot.promptBoard === 'string' && shot.promptBoard.trim()) lines.push(`- **Промпт раскадровки плана:** ${shot.promptBoard}`)
  lines.push(`- **Промпт оживления:** ${shot.promptVideo || '— не собран —'}`)
  if (String(shot.endsOn || '').trim()) lines.push(`- **Финальный кадр (ENDS ON):** ${String(shot.endsOn).trim()}`)
  lines.push(`- **Фото-референсы:** ${photos.length ? photos.join(', ') : 'нет'}`)
  lines.push(`- **Файлы (звук, речь и др.):** ${files.length ? files.join(', ') : 'нет'}`)
  lines.push('')
  return lines.join('\n')
}

export function createRefineRequest(root, rel, body) {
  const shotId = body?.shotId === undefined || body?.shotId === null ? '' : String(body.shotId).trim()
  if (!shotId || shotId.length > 20) throw new ValidationError('не указан кадр для доработки')
  const projectAbs = resolveInside(root, rel, 'проект')
  if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const { data } = readShotlist(projectAbs)
  const shots = Array.isArray(data.shots) ? data.shots : []
  const shot = shots.find((item) => String(item.id) === shotId)
  if (!shot) throw new ValidationError(`кадр #${shotId} не найден в шот-листе`)

  const now = new Date()
  const taskText = buildRefineText({ data, rel, shot, createdAtHuman: humanStamp(now) })
  const filename = writeTaskFile(projectAbs, fileStamp(now), TITLE, taskText + '\n')
  return {
    ok: true,
    file: `${TASKS_DIR}/${filename}`,
    title: TITLE,
    shotId,
    taskText,
  }
}
