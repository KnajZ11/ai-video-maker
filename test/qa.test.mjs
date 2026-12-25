import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseRatio, parseLoudness, inspectAtoms, evaluateVideo } from '../lib/qa.mjs'

test('parseRatio и parseLoudness читают вывод ffmpeg/ffprobe', () => {
  assert.equal(parseRatio('30/1'), 30)
  assert.equal(parseRatio('30000/1001').toFixed(2), '29.97')
  assert.equal(parseRatio('плохо'), null)
  const sample = `[Parsed_ebur128_0] t: 26.3 I: -13.2 LUFS\nSummary:\n  Integrated loudness:\n    I:         -13.2 LUFS\n  True peak:\n    Peak:       -0.4 dBFS\n`
  assert.deepEqual(parseLoudness(sample), { integrated: -13.2, peak: -0.4 })
  assert.equal(parseLoudness('нет звука'), null)
})

function atom(type, payloadSize = 4) {
  const buf = Buffer.alloc(8 + payloadSize)
  buf.writeUInt32BE(8 + payloadSize, 0)
  buf.write(type, 4, 4, 'latin1')
  return buf
}

test('inspectAtoms: faststart по порядку moov/mdat', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-atoms-'))
  try {
    const good = join(dir, 'good.mp4')
    writeFileSync(good, Buffer.concat([atom('ftyp'), atom('moov', 12), atom('mdat', 20)]))
    assert.equal(inspectAtoms(good).faststart, true)
    const bad = join(dir, 'bad.mp4')
    writeFileSync(bad, Buffer.concat([atom('ftyp'), atom('mdat', 20), atom('moov', 12)]))
    assert.equal(inspectAtoms(bad).faststart, false)
    const noMdat = join(dir, 'nomoov.mp4')
    writeFileSync(noMdat, Buffer.concat([atom('ftyp'), atom('free', 4)]))
    assert.equal(inspectAtoms(noMdat).faststart, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

function probeFixture(overrides = {}) {
  return {
    streams: [
      {
        codec_type: 'video', codec_name: 'h264', profile: 'High', width: 1080, height: 1920, pix_fmt: 'yuv420p',
        color_range: 'tv', color_space: 'bt709', color_transfer: 'bt709', color_primaries: 'bt709',
        avg_frame_rate: '30/1', r_frame_rate: '30/1', ...overrides.video,
      },
      { codec_type: 'audio', codec_name: 'aac', sample_rate: '48000', channels: 2, ...overrides.audio },
    ],
    format: { duration: '40.0', bit_rate: '8000000', size: '40000000', ...overrides.format },
  }
}

test('evaluateVideo: эталонный файл проходит все проверки', () => {
  const result = evaluateVideo(probeFixture(), { integrated: -14.1, peak: -1.8 }, { faststart: true })
  assert.equal(result.summary.passed, true)
  assert.equal(result.summary.fail, 0)
  assert.equal(result.checks.length, 10)
})

test('evaluateVideo: ловит брак по кадру, звуку, faststart и громкости', () => {
  const probe = probeFixture({
    video: { width: 720, height: 1280, avg_frame_rate: '25/1', r_frame_rate: '25/1', color_space: 'bt601' },
    audio: { sample_rate: '44100' },
    format: { duration: '12' },
  })
  const result = evaluateVideo(probe, { integrated: -10, peak: -0.2 }, { faststart: false })
  const failed = result.checks.filter((c) => c.status === 'fail').map((c) => c.id)
  for (const id of ['resolution', 'fps', 'color', 'audio', 'faststart', 'duration', 'loudness', 'peak']) {
    assert.ok(failed.includes(id), `нет ошибки ${id}`)
  }
  assert.equal(result.summary.passed, false)
  const noAudio = evaluateVideo({ streams: [probe.streams[0]], format: probe.format }, null, { faststart: true })
  assert.equal(noAudio.checks.find((c) => c.id === 'audio').status, 'fail')
})
