import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPlanMarkdown, buildPlanHtml } from '../lib/export-plan.mjs'
import { addGeneration } from '../lib/generations.mjs'
import { addReview } from '../lib/reviews.mjs'

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'studio-export-'))
  const dir = join(root, 'Проект')
  mkdirSync(join(dir, 'задания'), { recursive: true })
  const data = {
    project: 'Экспорт-тест', kind: 'order', service: 'v1', stylePreset: 'photo', targetDuration: 8,
    shots: [
      {
        id: '1', title: 'Хук <b>', duration: 4, status: 'готов', idea: 'Кот | на крыше <script>alert(1)</script>',
        shotType: 'wide', promptFrame: 'Кадр <script>', promptVideo: 'Видео & движение', endsOn: 'Хвост скрывается',
        photos: ['референсы/1/кот.png'], files: [],
      },
    ],
  }
  writeFileSync(join(dir, 'шотлист.json'), JSON.stringify(data, null, 2) + '\n', 'utf8')
  writeFileSync(join(dir, 'задания', '2026-12-26-120000 — Черновик.md'), '# Черновик\n', 'utf8')
  addGeneration(root, 'Проект', { shotId: '1', kind: 'image', model: 'Seedream', tokens: 120, note: 'ключевой кадр' })
  addReview(root, 'Проект', { shotId: '1', text: 'Поправить свет' }, 'owner')
  return { root, dir }
}

test('export-plan: Markdown содержит проект, кадры, ревью, генерации и задания', () => {
  const { root } = makeProject()
  try {
    const md = buildPlanMarkdown(root, 'Проект')
    assert.match(md, /^# Экспорт-тест — план съёмки/m)
    assert.match(md, /\*\*Услуга:\*\* V1 · ИИ-видео из ваших фото/)
    assert.match(md, /\*\*Бюджет генераций:\*\* до 0 мастер-кадров \+ до 3 ИИ-видео/)
    assert.match(md, /\*\*Факт генераций:\*\* мастер-кадры 1 · видео 0 · звук 0 · другое 0 · токены 120/)
    assert.match(md, /\| 1 \| Хук <b> \| 4 \| готов \| Общий \| Кот \\\| на крыше/)
    assert.match(md, /Промпт мастер-кадра:\*\* Кадр <script>/)
    assert.match(md, /\[открыто\] #1 · владелец/)
    assert.match(md, /мастер-кадр · кадр #1 · Seedream · 120 токенов/)
    assert.match(md, /## Задания и заявки\n\n- Черновик · 2026-12-26-120000 — Черновик\.md/)
    assert.throws(() => buildPlanMarkdown(root, 'Нет папки'), /папка проекта не найдена/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('export-plan: HTML экранирует пользовательский текст и содержит печатные секции', () => {
  const { root } = makeProject()
  try {
    const html = buildPlanHtml(root, 'Проект')
    assert.match(html, /<!DOCTYPE html>/)
    assert.match(html, /@page \{ size: A4/)
    assert.match(html, /Экспорт-тест — план съёмки/)
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
    assert.ok(!html.includes('<script>alert(1)</script>'))
    assert.ok(!html.includes('Кадр <script>'))
    assert.match(html, /&lt;b&gt;/)
    assert.match(html, /Поправить свет/)
    assert.match(html, /Seedream/)
    assert.match(html, /Черновик/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
