import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appWindowArgs } from '../lib/app-window.mjs'

test('appWindowArgs: --window-size только на первом запуске, дальше окно помнит профиль', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-window-'))
  try {
    const target = 'http://127.0.0.1:4318/'
    const first = appWindowArgs(target, dir)
    assert.ok(first.includes('--window-size=1440,920'))
    assert.ok(first.includes(`--app=${target}`))
    assert.ok(first.includes(`--user-data-dir=${dir}`))
    assert.ok(first.includes('--no-first-run'))
    mkdirSync(join(dir, 'Default'), { recursive: true })
    writeFileSync(join(dir, 'Default', 'Preferences'), '{}')
    const next = appWindowArgs(target, dir)
    assert.equal(next.some((arg) => arg.startsWith('--window-size')), false)
    assert.ok(next.includes(`--app=${target}`))
    assert.ok(next.includes(`--user-data-dir=${dir}`))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
