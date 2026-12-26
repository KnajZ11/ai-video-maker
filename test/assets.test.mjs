import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listProjectAssets } from '../lib/assets.mjs'

function put(dir, rel, text = 'x') {
  const full = join(dir, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, text)
}

test('assets: собирает фото, видео, звук и документы проекта, пропускает служебное', () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-assets-'))
  const dir = join(root, 'Проект')
  try {
    mkdirSync(dir)
    put(dir, 'референсы/1/фото.png')
    put(dir, 'кадры/01-хук.jpg')
    put(dir, 'клипы/01-движение.mp4')
    put(dir, 'музыка/трек.mp3')
    put(dir, 'экспорт/ролик.mp4')
    put(dir, 'документ.txt', 'текст')
    put(dir, 'шотлист.json', '{}')
    put(dir, 'задания/2026-12-26-120000 — Черновик.md', '# x')
    put(dir, 'история-версий/снимок.jpg')
    put(dir, '.скрытое.png')
    const result = listProjectAssets(root, 'Проект')
    const paths = result.assets.map((asset) => asset.path)
    assert.ok(paths.includes('референсы/1/фото.png'))
    assert.ok(paths.includes('кадры/01-хук.jpg'))
    assert.ok(paths.includes('клипы/01-движение.mp4'))
    assert.ok(paths.includes('музыка/трек.mp3'))
    assert.ok(paths.includes('экспорт/ролик.mp4'))
    assert.ok(paths.includes('документ.txt'))
    assert.ok(!paths.includes('шотлист.json'))
    assert.ok(!paths.some((p) => p.startsWith('задания/') || p.startsWith('история-версий/') || p.includes('.скрытое')))
    const photo = result.assets.find((asset) => asset.path === 'референсы/1/фото.png')
    assert.equal(photo.kind, 'image')
    assert.equal(photo.shotId, '1')
    assert.equal(photo.folder, 'референсы')
    assert.equal(photo.rel, 'Проект/референсы/1/фото.png')
    assert.equal(result.counts.image, 2)
    assert.equal(result.counts.video, 2)
    assert.equal(result.counts.audio, 1)
    assert.equal(result.counts.doc, 1)
    assert.equal(listProjectAssets(root, 'Проект', 2).assets.length, 2)
    assert.throws(() => listProjectAssets(root, 'Нет папки'), /папка проекта не найдена/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
