// Сборка промптов по проекту: описания + фото + стиль → prompt у кадров и промпты\план-сборки.md.

import { existsSync, mkdirSync, copyFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { ValidationError, resolveInside } from './paths.mjs'
import { readShotlist, saveShotlist } from './shotlist.mjs'
import { getStyle, inferStylePreset } from './styles.mjs'
import { effectiveIdea, composeFramePrompt, composeBoardPrompt, composeVideoPrompt, buildPlan } from './plan-builder.mjs'

const PLAN_DIR = 'промпты'
const PLAN_FILE = 'план-сборки.md'

function writePlan(projectAbs, planText) {
  const dir = join(projectAbs, PLAN_DIR)
  mkdirSync(dir, { recursive: true })
  const target = join(dir, PLAN_FILE)
  const temp = target + '.tmp'
  if (existsSync(target)) copyFileSync(target, target + '.bak')
  writeFileSync(temp, planText + '\n', 'utf8')
  renameSync(temp, target)
}

export function buildPromptsForProject(root, rel) {
  const projectAbs = resolveInside(root, rel, 'проект')
  if (!existsSync(projectAbs)) throw new ValidationError('папка проекта не найдена')
  const { fileName, data } = readShotlist(projectAbs)
  const styleId = inferStylePreset(data)
  if (!styleId) throw new ValidationError('Сначала выбери стиль ролика в карточке проекта и сохрани.')
  const style = getStyle(styleId)
  const projectStyle = String(data.style || '').trim()
  const styleText = (styleId === 'custom' || (styleId === 'photo' && projectStyle)) ? projectStyle : style.promptStyle

  const skipped = []
  let updated = 0
  const updatedShots = data.shots.map((shot) => {
    const idea = effectiveIdea(shot)
    if (!idea) {
      skipped.push(String(shot.id))
      return shot
    }
    const promptFrame = composeFramePrompt(shot, styleId, { styleText, negatives: data.negatives || '' })
    const promptBoard = composeBoardPrompt(shot, styleId, { styleText, negatives: data.negatives || '' })
    const promptVideo = composeVideoPrompt(shot, styleId, { negatives: data.negatives || '' })
    updated += 1
    const { prompt: _legacyPrompt, promptBoard: _legacyBoard, ...rest } = shot
    const nextShot = { ...rest, idea: shot.idea !== undefined ? shot.idea : idea, promptFrame, promptVideo }
    if (promptBoard) nextShot.promptBoard = promptBoard
    return nextShot
  })
  if (updated === 0) throw new ValidationError('Ни у одного кадра не заполнено «Как я представляю» — сначала опиши сцены своими словами.')

  const planText = buildPlan({
    projectName: data.project || rel,
    styleId,
    styleText,
    negatives: data.negatives || '',
    targetDuration: data.targetDuration ?? null,
    shots: updatedShots,
  })
  const saved = saveShotlist(projectAbs, fileName, {
    shots: updatedShots,
    targetDuration: data.targetDuration ?? null,
    stylePreset: styleId,
  })
  writePlan(projectAbs, planText)

  return {
    ok: true,
    updated,
    skipped,
    skippedCount: skipped.length,
    planFile: `${PLAN_DIR}/${PLAN_FILE}`,
    planText,
    stylePreset: saved.stylePreset,
    styleLabel: style.label,
    summary: saved.summary,
  }
}
