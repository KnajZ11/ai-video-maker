// Версия AI Video Maker — единственный источник для сервера, CLI, UI и тестов.

export const APP_NAME = 'AI Video Maker'
export const APP_VERSION = '1.1.0'
export const APP_UPDATED = '2026-12-26'

export function versionInfo() {
  return { name: APP_NAME, version: APP_VERSION, updated: APP_UPDATED }
}
