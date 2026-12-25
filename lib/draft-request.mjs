// Заявка агенту «Черновик»: файл в задания\ проекта с просьбой придумать идею/заготовку.
// Сам шот-лист не меняет — только сохраняет пожелания владельца в файл задания.

import { existsSync, statSync } from 'node:fs'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist } from './shotlist.mjs'
import { getStyle, inferStylePreset } from './styles.mjs'
import { humanStamp, fileStamp, writeTaskFile } from './agent-task.mjs'

const TASKS_DIR = 'задания'
const TITLE = 'Черновик'
const MAX_NOTE = 1500

function shotLine(shot) {
  const status = shot.status ? ` · ${shot.status}` : ''
  const idea = String(shot.idea ?? shot.prompt ?? '').trim()
  const ideaPart = idea ? ` — ${idea.slice(0, 160)}${idea.length > 160 ? '…' : ''}` : ''
  return `- #${shot.id} — ${shot.title || 'без названия'} · ${Number(shot.duration) || '—'} с${status}${ideaPart}`
}

function buildDraftText({ data, rel, note, createdAtHuman }) {
  const shots = Array.isArray(data.shots) ? data.shots : []
  const styleId = inferStylePreset(data)
  const style = styleId ? getStyle(styleId) : null
  const styleLabel = style?.label || String(data.style || '').trim() || 'не выбран'
  const lines = []
  lines.push(`# Заявка агенту — ${TITLE}`, '')
  lines.push(`- **Проект:** ${data.project || rel}`)
  lines.push(`- **Папка проекта:** ${rel}`)
  lines.push(`- **Тип задания:** ${TITLE}`)
  lines.push('- **Статус:** ждёт агента')
  lines.push(`- **Создано:** ${createdAtHuman} (пульт производства)`)
  lines.push(`- **Кадров сейчас:** ${shots.length}`)
  lines.push(`- **Стиль:** ${styleLabel}`)
  lines.push('')
  lines.push('## Что сделать')
  lines.push('- Придумать 2–3 направления или один цельный черновик следующей серии/ролика под название проекта и пожелания ниже.')
  lines.push('- Если тема про кота — сверить с лором (`Пит-стоп по-кошачьи\\ВСЕЛЕННАЯ.md`) и принципами юмора (`ПРИНЦИПЫ-КОМЕДИИ.md`): кот Шкиф говорит коротко, одна фраза за эпизод, без «мяу» вместо слов; юмор из ситуации и работы, не из того, что он кот.')
  lines.push('- Вернуть владельцу идею с хуком, поворотом и финальным гэгом; без его выбора не переписывать существующие кадры.')
  lines.push('- Если кадров нет или владелец выбрал направление — заполнить `шотлист.json` черновиком: кадры со статусом «идея», названия, описания, длительности, блоки, черновые ракурсы и `endsOn`; стиль и готовые кадры не менять, прежняя версия уйдёт в `.bak`.')
  lines.push('- Платные генерации и установки не запускать без отдельного ответа владельца о бюджете.')
  lines.push('')
  lines.push('## Пожелания владельца', '')
  lines.push(note || '— не заполнено —', '')
  lines.push('## Сейчас в шот-листе (кратко)', '')
  if (shots.length) {
    for (const shot of shots.slice(0, 60)) lines.push(shotLine(shot))
    if (shots.length > 60) lines.push(`- … и ещё ${shots.length - 60} кадр(ов)`)
  } else {
    lines.push('— кадров пока нет —')
  }
  lines.push('')
  return lines.join('\n')
}

export function createDraftRequest(root, rel, body) {
  const noteRaw = body?.note === undefined || body?.note === null ? '' : String(body.note).trim()
  if (noteRaw.length > MAX_NOTE) throw new ValidationError(`пожелания к черновику — до ${MAX_NOTE} символов`)
  const projectAbs = resolveInside(root, rel, 'проект')
  if (!existsSync(projectAbs) || !statSync(projectAbs).isDirectory()) throw new ValidationError('папка проекта не найдена')
  const { data } = readShotlist(projectAbs)
  const now = new Date()
  const taskText = buildDraftText({ data, rel, note: noteRaw, createdAtHuman: humanStamp(now) })
  const filename = writeTaskFile(projectAbs, fileStamp(now), TITLE, taskText + '\n')
  return {
    ok: true,
    file: `${TASKS_DIR}/${filename}`,
    title: TITLE,
    taskText,
  }
}
