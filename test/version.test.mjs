import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_NAME, APP_UPDATED, APP_VERSION, versionInfo } from '../lib/version.mjs'
import { runCli } from '../lib/pult-cli.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

test('version: semver, дата и вывод CLI без сервера', async () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/)
  assert.match(APP_UPDATED, /^\d{4}-\d{2}-\d{2}$/)
  assert.deepEqual(versionInfo(), { name: APP_NAME, version: APP_VERSION, updated: APP_UPDATED })

  const plain = []
  assert.equal(await runCli(['--version'], { stdout: (line) => plain.push(line) }), 0)
  assert.equal(plain.join('\n'), `${APP_NAME} ${APP_VERSION} · обновлено ${APP_UPDATED}`)

  const machine = []
  assert.equal(await runCli(['--version', '--json'], { stdout: (line) => machine.push(line) }), 0)
  assert.deepEqual(JSON.parse(machine.join('')), versionInfo())

  const short = []
  assert.equal(await runCli(['-v'], { stdout: (line) => short.push(line) }), 0)
  assert.equal(short.join('\n'), plain.join('\n'))
})

test('version: CHANGELOG, README и кэш service worker совпадают с APP_VERSION', () => {
  const changelog = read('CHANGELOG.md')
  const firstEntry = changelog.split(/\r?\n/).find((line) => line.startsWith('## '))
  assert.equal(firstEntry, `## ${APP_VERSION} — ${APP_UPDATED}`)
  assert.ok(read('README.md').includes(`Текущая версия: **${APP_VERSION}** (${APP_UPDATED})`))
  assert.ok(read('public/sw.js').includes(`const CACHE = 'avm-shell-${APP_VERSION}'`))
})
