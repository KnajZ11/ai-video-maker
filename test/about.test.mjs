import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APP_VERSION } from '../lib/version.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')
const DEV_LINE = 'Разработчик: A. Radivilko · @wild_cat_works'

test('about: кнопка «О приложении», строка разработчика и подключение модуля', () => {
  const html = read('public/index.html')
  assert.ok(html.includes('id="open-about"'))
  assert.ok(html.includes('aria-haspopup="dialog"'))
  assert.ok(html.includes('О приложении · <span id="app-version">'))
  assert.ok(html.includes(`<p class="side-dev">${DEV_LINE}</p>`))
  assert.ok(!html.includes(`v${APP_VERSION}`), 'версия не должна быть захардкожена в HTML')
  assert.ok(read('public/app.js').includes("import { initAbout } from './about.js'"))
  assert.ok(read('public/app.js').includes('initAbout()'))
  assert.ok(read('lib/static.mjs').includes("'/about.js': js('about.js')"))
  assert.ok(read('public/sw.js').includes("'/about.js'"))
})

test('about: окно с версией и двумя плитками Instagram без лишних ссылок', () => {
  const about = read('public/about.js')
  assert.ok(about.includes("api('/api/health')"))
  assert.ok(about.includes("textContent = `v${appInfo.version}`"))
  assert.ok(about.includes("text: 'О приложении'"))
  assert.ok(about.includes('openAboutModal'))
  assert.ok(about.includes('initAbout'))
  assert.ok(about.includes(DEV_LINE))
  assert.ok(!about.includes('innerHTML'))
  assert.ok(about.includes("target: '_blank'"))
  assert.ok(about.includes("rel: 'noopener noreferrer'"))
  const urls = [...new Set(about.match(/https:\/\/[^'"\s]+/g) || [])].sort()
  assert.deepEqual(urls, [
    'https://www.instagram.com/andreiradivilko/',
    'https://www.instagram.com/wild_cat_works/',
  ])
  assert.ok(about.includes("'@andreiradivilko'"))
  assert.ok(about.includes("'@wild_cat_works'"))
  const readme = read('README.md').replace(/\s+/g, ' ')
  assert.ok(readme.includes(`О приложении · v${APP_VERSION}`))
  assert.ok(readme.includes(DEV_LINE))
})
