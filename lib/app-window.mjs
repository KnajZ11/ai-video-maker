// Локальный браузер для окна приложения и печати PDF: Edge/Chrome без сети.

import { existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'

export function browserCandidates() {
  return [
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ]
}

export function findBrowserExecutable() {
  return browserCandidates().find((candidate) => existsSync(candidate)) || null
}

export function openBrowser(target) {
  const [cmd, args] = process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', target]]
    : process.platform === 'darwin' ? ['open', [target]] : ['xdg-open', [target]]
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true })
    child.unref()
  } catch {
    console.log('Браузер не открылся сам — открой адрес вручную.')
  }
}

// Размер по умолчанию задаётся только на первом запуске (профиля ещё нет). Дальше Edge/Chrome
// сами восстанавливают последнее положение, размер и развёрнутое окно из профиля — если не
// передавать --window-size, иначе он каждый раз перебивает сохранённое окно размером 1440×920.
export function appWindowArgs(target, profileDir) {
  const firstRun = !existsSync(join(profileDir, 'Default', 'Preferences'))
  return [
    `--app=${target}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=msEdgeFirstRunExperience',
    ...(firstRun ? ['--window-size=1440,920'] : []),
  ]
}

export function openAppWindow(target) {
  const exe = findBrowserExecutable()
  if (!exe) return openBrowser(target)
  const profileDir = join(process.env.LOCALAPPDATA || join(process.env.USERPROFILE || '.', 'AppData', 'Local'), 'AI-Video-Maker', 'browser')
  mkdirSync(profileDir, { recursive: true })
  try {
    const child = spawn(exe, appWindowArgs(target, profileDir), { stdio: 'ignore', detached: true })
    child.unref()
  } catch {
    openBrowser(target)
  }
}
