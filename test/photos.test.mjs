import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sniffImage, safeBaseName, safeSegment, savePhoto, saveAttachment, PHOTO_MAX_BYTES, FILE_MAX_BYTES } from '../lib/photos.mjs'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])
const GIF = Buffer.from('GIF89a....', 'latin1')
const WEBP = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP', 'latin1')])

test('sniffImage: узнаёт PNG/JPG/GIF/WEBP и отвергает остальное', () => {
  assert.deepEqual(sniffImage(PNG), { ext: 'png', mime: 'image/png' })
  assert.deepEqual(sniffImage(JPG), { ext: 'jpg', mime: 'image/jpeg' })
  assert.deepEqual(sniffImage(GIF), { ext: 'gif', mime: 'image/gif' })
  assert.deepEqual(sniffImage(WEBP), { ext: 'webp', mime: 'image/webp' })
  assert.equal(sniffImage(Buffer.from('hello')), null)
  assert.equal(sniffImage(Buffer.alloc(0)), null)
})

test('safeBaseName и safeSegment: чистят опасные имена', () => {
  assert.equal(safeBaseName('Логотип WILD CAT?.PNG'), 'Логотип WILD CAT_')
  assert.equal(safeBaseName('../../секрет.png'), 'секрет')
  assert.equal(safeBaseName('..'), 'фото')
  assert.equal(safeSegment('12'), '12')
  assert.equal(safeSegment('a/b\\c'), 'a_b_c')
  assert.equal(safeSegment('..'), 'shot')
})

test('savePhoto: сохраняет в референсы/<id>, не перезаписывает и ловит брак', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-photos-'))
  try {
    const first = savePhoto(dir, '1', 'Логотип.png', PNG)
    assert.equal(first, 'референсы/1/Логотип.png')
    assert.ok(existsSync(join(dir, 'референсы', '1', 'Логотип.png')))
    const second = savePhoto(dir, '1', 'Логотип.png', PNG)
    assert.equal(second, 'референсы/1/Логотип-2.png')
    assert.deepEqual(readFileSync(join(dir, 'референсы', '1', 'Логотип.png')), PNG)
    assert.throws(() => savePhoto(dir, '1', 'evil.png', Buffer.from('not image')), /PNG, JPG, WEBP или GIF/)
    assert.throws(() => savePhoto(dir, '1', 'big.png', Buffer.alloc(PHOTO_MAX_BYTES + 1)), /больше 8 МБ/)
    assert.throws(() => savePhoto(dir, '1', 'empty.png', Buffer.alloc(0)), /пустой/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('saveAttachment: сохраняет звук/речь/документы, не перезаписывает и ловит запрещённые типы', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-files-'))
  try {
    const wav = Buffer.from('RIFF....WAVEfmt ')
    const first = saveAttachment(dir, '3', 'Звук двигателя.wav', wav)
    assert.equal(first, 'референсы/3/Звук двигателя.wav')
    assert.ok(existsSync(join(dir, 'референсы', '3', 'Звук двигателя.wav')))
    assert.equal(saveAttachment(dir, '3', 'Звук двигателя.wav', wav), 'референсы/3/Звук двигателя-2.wav')
    assert.equal(saveAttachment(dir, '3', 'речь.mp3', Buffer.from('ID3fake')), 'референсы/3/речь.mp3')
    assert.equal(saveAttachment(dir, '3', 'сценарий.docx', Buffer.from('PK')), 'референсы/3/сценарий.docx')
    assert.throws(() => saveAttachment(dir, '3', 'virus.exe', Buffer.from('MZ')), /можно прикрепить/)
    assert.throws(() => saveAttachment(dir, '3', 'страница.html', Buffer.from('<html>')), /можно прикрепить/)
    assert.throws(() => saveAttachment(dir, '3', 'big.wav', Buffer.alloc(FILE_MAX_BYTES + 1)), /больше 25 МБ/)
    assert.throws(() => saveAttachment(dir, '3', 'empty.wav', Buffer.alloc(0)), /пустой/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
