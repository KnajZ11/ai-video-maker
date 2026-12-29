// Экспорт плана проекта в Markdown и HTML для печати (PDF собирает браузер).

import { existsSync, statSync } from 'node:fs'
import { resolveInside } from './paths.mjs'
import { readShotlist } from './shotlist.mjs'
import { getStyle, inferStylePreset } from './styles.mjs'
import { getService, serviceBudget, servicePlan } from './services.mjs'
import { getShotType } from './shot-types.mjs'
import { readReviews } from './reviews.mjs'
import { readGenerations } from './generations.mjs'
import { listProjectTasks } from './tasks.mjs'

const GEN_KIND = { image: 'мастер-кадр', video: 'видео', audio: 'звук', other: 'другое' }
const ROLE = { owner: 'владелец', agent: 'агент', pult: 'AI Video Maker' }

function mdCell(value) {
  const text = String(value ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim()
  return text || '—'
}

function esc(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function collectPlan(root, rel) {
  const abs = resolveInside(root, rel, 'проект')
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new Error('папка проекта не найдена')
  const { fileName, data, summary } = readShotlist(abs)
  const shots = Array.isArray(data.shots) ? data.shots : []
  const service = getService(data.service)
  const styleId = inferStylePreset(data)
  const style = styleId ? getStyle(styleId) : null
  const budget = service ? serviceBudget(service.id, data.targetDuration) : null
  const plan = service ? servicePlan(service.id, data.targetDuration, shots) : null
  return {
    rel, fileName, project: typeof data.project === 'string' && data.project.trim() ? data.project.trim() : rel,
    kind: data.kind === 'order' || data.kind === 'project' ? data.kind : (rel.startsWith('Заказы/') ? 'order' : 'project'),
    targetDuration: Number.isFinite(data.targetDuration) ? data.targetDuration : null,
    styleLabel: style?.label || (typeof data.style === 'string' ? data.style.trim() : '') || 'не выбран',
    service, budget, plan, summary, shots,
    reviews: readReviews(abs), generations: readGenerations(abs), tasks: listProjectTasks(root, rel, 20),
  }
}

export function buildPlanMarkdown(root, rel) {
  const info = collectPlan(root, rel)
  const lines = []
  lines.push(`# ${info.project} — план съёмки`, '')
  lines.push(`- **Файл:** ${info.rel}/${info.fileName}`)
  lines.push(`- **Тип:** ${info.kind === 'order' ? 'заказ' : 'проект'}`)
  lines.push(`- **Услуга:** ${info.service ? `${info.service.code} · ${info.service.label} (${info.service.format}; ${info.service.durationsText})` : 'не выбрана'}`)
  lines.push(`- **Стиль:** ${info.styleLabel}`)
  lines.push(`- **Хронометраж:** ${info.summary.count} кадр(ов) · ${info.summary.totalDuration} с${info.targetDuration !== null ? ` · цель ${info.targetDuration} с` : ''}`)
  if (info.budget) {
    const tier = info.budget.upTo ? ` · расчёт на ${info.budget.upTo} с` : ''
    lines.push(`- **Бюджет генераций:** до ${info.budget.images} мастер-кадров + до ${info.budget.clips} ИИ-видео${tier} (если все кадры через ИИ — ${info.plan.planned.images} + ${info.plan.planned.clips})`)
  }
  const g = info.generations.summary
  lines.push(`- **Факт генераций:** мастер-кадры ${g.images} · видео ${g.videos} · звук ${g.audio} · другое ${g.other} · токены ${g.tokens}`)
  lines.push(`- **Собрано:** ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`)
  lines.push('', '## Кадры', '', '| # | Кадр | Длительность, с | Статус | Ракурс | Что в кадре | Финал (ENDS ON) |', '|---|---|---:|---|---|---|---|')
  for (const shot of info.shots) {
    const type = getShotType(shot.shotType)
    lines.push(`| ${mdCell(shot.id)} | ${mdCell(shot.title)} | ${mdCell(shot.duration)} | ${mdCell(shot.status || 'идея')} | ${mdCell(type?.title || shot.shotType || '—')} | ${mdCell(shot.idea ?? shot.prompt)} | ${mdCell(shot.endsOn)} |`)
  }
  lines.push('', '## Детали кадров', '')
  for (const shot of info.shots) {
    lines.push(`### #${shot.id} — ${shot.title || 'без названия'}`, '')
    if (String(shot.idea ?? shot.prompt ?? '').trim()) lines.push(`- **Как я представляю:** ${mdCell(shot.idea ?? shot.prompt)}`)
    if (String(shot.promptFrame || '').trim()) lines.push(`- **Промпт мастер-кадра:** ${mdCell(shot.promptFrame)}`)
    if (String(shot.promptBoard || '').trim()) lines.push(`- **Промпт раскадровки плана:** ${mdCell(shot.promptBoard)}`)
    if (String(shot.promptVideo || '').trim()) lines.push(`- **Промпт оживления:** ${mdCell(shot.promptVideo)}`)
    if (String(shot.endsOn || '').trim()) lines.push(`- **Финальный кадр (ENDS ON):** ${mdCell(shot.endsOn)}`)
    if (Array.isArray(shot.photos) && shot.photos.length) lines.push(`- **Фото:** ${shot.photos.map(mdCell).join(', ')}`)
    if (Array.isArray(shot.files) && shot.files.length) lines.push(`- **Файлы:** ${shot.files.map(mdCell).join(', ')}`)
    lines.push('')
  }
  lines.push('## Ревью', '')
  if (!info.reviews.length) lines.push('Пока нет.')
  for (const note of info.reviews) {
    lines.push(`- ${note.resolved ? '[закрыто]' : '[открыто]'} #${note.shotId} · ${ROLE[note.actor] || note.actor || '—'} · ${String(note.at || '').slice(0, 16).replace('T', ' ')} · ${mdCell(note.text)}`)
  }
  lines.push('', '## Генерации', '')
  if (!info.generations.entries.length) lines.push('Пока нет.')
  for (const entry of info.generations.entries) {
    lines.push(`- ${String(entry.at || '').slice(0, 16).replace('T', ' ')} · ${GEN_KIND[entry.kind] || entry.kind}${entry.shotId ? ` · кадр #${entry.shotId}` : ''}${entry.model ? ` · ${entry.model}` : ''}${Number.isFinite(entry.tokens) ? ` · ${entry.tokens} токенов` : ''}${entry.note ? ` · ${mdCell(entry.note)}` : ''}`)
  }
  lines.push('', '## Задания и заявки', '')
  if (!info.tasks.length) lines.push('Пока нет.')
  for (const task of info.tasks) lines.push(`- ${mdCell(task.title)} · ${mdCell(task.name)} · ${String(task.at || '').slice(0, 10)}`)
  lines.push('')
  return lines.join('\n')
}

export function buildPlanHtml(root, rel) {
  const info = collectPlan(root, rel)
  const shotsRows = info.shots.map((shot) => {
    const type = getShotType(shot.shotType)
    return `<tr><td>#${esc(shot.id)}</td><td>${esc(shot.title)}</td><td>${esc(shot.duration)} с</td><td>${esc(shot.status || 'идея')}</td><td>${esc(type?.title || shot.shotType || '—')}</td><td>${esc((shot.idea ?? shot.prompt) || '—')}</td></tr>`
  }).join('')
  const details = info.shots.map((shot) => {
    const rows = [
      ['Как я представляю', shot.idea ?? shot.prompt],
      ['Промпт мастер-кадра', shot.promptFrame],
      ['Промпт раскадровки плана', shot.promptBoard],
      ['Промпт оживления', shot.promptVideo],
      ['Финальный кадр (ENDS ON)', shot.endsOn],
      ['Фото', Array.isArray(shot.photos) && shot.photos.length ? shot.photos.join(', ') : ''],
      ['Файлы', Array.isArray(shot.files) && shot.files.length ? shot.files.join(', ') : ''],
    ].filter(([, value]) => String(value ?? '').trim())
    return `<div class="shot"><h3>#${esc(shot.id)} — ${esc(shot.title || 'без названия')} <span>${esc(shot.duration)} с · ${esc(shot.status || 'идея')}</span></h3>${rows.map(([label, value]) => `<p><b>${esc(label)}:</b> ${esc(value)}</p>`).join('')}</div>`
  }).join('')
  const reviews = info.reviews.length
    ? info.reviews.map((note) => `<li>${note.resolved ? '[закрыто]' : '[открыто]'} #${esc(note.shotId)} · ${esc(ROLE[note.actor] || note.actor || '—')} · ${esc(String(note.at || '').slice(0, 16).replace('T', ' '))} — ${esc(note.text)}</li>`).join('')
    : '<li>Пока нет.</li>'
  const generations = info.generations.entries.length
    ? info.generations.entries.map((entry) => `<li>${esc(String(entry.at || '').slice(0, 16).replace('T', ' '))} · ${esc(GEN_KIND[entry.kind] || entry.kind)}${entry.shotId ? ` · кадр #${esc(entry.shotId)}` : ''}${entry.model ? ` · ${esc(entry.model)}` : ''}${Number.isFinite(entry.tokens) ? ` · ${esc(entry.tokens)} токенов` : ''}${entry.note ? ` — ${esc(entry.note)}` : ''}</li>`).join('')
    : '<li>Пока нет.</li>'
  const tasks = info.tasks.length ? info.tasks.map((task) => `<li>${esc(task.title)} — ${esc(task.name)}</li>`).join('') : '<li>Пока нет.</li>'
  const g = info.generations.summary
  const meta = [
    ['Файл', `${info.rel}/${info.fileName}`],
    ['Тип', info.kind === 'order' ? 'заказ' : 'проект'],
    ['Услуга', info.service ? `${info.service.code} · ${info.service.label} (${info.service.format}; ${info.service.durationsText})` : 'не выбрана'],
    ['Стиль', info.styleLabel],
    ['Хронометраж', `${info.summary.count} кадр(ов) · ${info.summary.totalDuration} с${info.targetDuration !== null ? ` · цель ${info.targetDuration} с` : ''}`],
    ['Бюджет генераций', info.budget ? `до ${info.budget.images} мастер-кадров + до ${info.budget.clips} ИИ-видео${info.budget.upTo ? ` (на ${info.budget.upTo} с)` : ''}` : '—'],
    ['Факт генераций', `мастер-кадры ${g.images} · видео ${g.videos} · звук ${g.audio} · токены ${g.tokens}`],
  ]
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>${esc(info.project)} — план съёмки</title><style>
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; } body { font: 11pt/1.45 "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; }
h1 { font-size: 20pt; margin: 0 0 8px; } h2 { font-size: 13pt; margin: 18px 0 8px; border-bottom: 1.5px solid #0f172a; padding-bottom: 4px; }
h3 { font-size: 11.5pt; margin: 0 0 5px; } h3 span { font-weight: 400; color: #64748b; font-size: 9.5pt; }
dl { display: grid; grid-template-columns: 130px 1fr; gap: 3px 10px; margin: 0; } dt { color: #64748b; } dd { margin: 0; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; } th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #eef2f7; } .shot { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin: 0 0 8px; page-break-inside: avoid; }
.shot p { margin: 2px 0; } ul { margin: 0; padding-left: 18px; } li { margin: 2px 0; }
.foot { margin-top: 16px; color: #64748b; font-size: 8.5pt; }
</style></head><body>
<h1>${esc(info.project)} — план съёмки</h1>
<dl>${meta.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
<h2>Кадры</h2><table><thead><tr><th>#</th><th>Кадр</th><th>Длит.</th><th>Статус</th><th>Ракурс</th><th>Что в кадре</th></tr></thead><tbody>${shotsRows}</tbody></table>
<h2>Детали кадров</h2>${details || '<p>Кадров нет.</p>'}
<h2>Ревью</h2><ul>${reviews}</ul>
<h2>Генерации</h2><ul>${generations}</ul>
<h2>Задания и заявки</h2><ul>${tasks}</ul>
<p class="foot">AI Video Maker · собрано ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC · локальный документ</p>
</body></html>`
}
