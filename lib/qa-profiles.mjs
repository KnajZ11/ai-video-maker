// Профили приёмки видео: рекламный ролик 20–60 с и короткие услуги V1–V6.

import { canonicalServiceId } from './services.mjs'

export const QA_PROFILES = {
  reel: {
    id: 'reel', label: 'Рекламный ролик · 20–60 с', service: 'ad',
    resolutions: [[1080, 1920], [1080, 1350]], resolutionLabel: 'Кадр 1080×1920 (4:5 — 1080×1350)',
    fps: 30, fpsTolerance: 0.05, fpsLabel: '30 кадров/с', minSec: 20, maxSec: 60, audioRequired: true,
  },
  v1: {
    id: 'v1', label: 'V1 · ИИ-видео из фото · 5–10 с', service: 'v1',
    resolutions: [[1080, 1920]], resolutionLabel: 'Кадр 1080×1920',
    fpsRange: [24, 60], fpsLabel: '24–60 кадров/с', minSec: 5, maxSec: 10, audioRequired: false,
  },
  v2: {
    id: 'v2', label: 'V2 · Короткий клип · 5–15 с', service: 'v2',
    resolutions: [[1080, 1920]], resolutionLabel: 'Кадр 1080×1920',
    fpsRange: [24, 60], fpsLabel: '24–60 кадров/с', minSec: 5, maxSec: 15, audioRequired: true,
  },
  v3: {
    id: 'v3', label: 'V3 · ИИ-ведущий / аватар · 15–45 с', service: 'v3',
    resolutions: [[1080, 1920]], resolutionLabel: 'Кадр 1080×1920',
    fpsRange: [24, 60], fpsLabel: '24–60 кадров/с', minSec: 15, maxSec: 45, audioRequired: true,
  },
  v4: {
    id: 'v4', label: 'V4 · Видеообложка / товар · 5–15 с', service: 'v4',
    resolutions: [[1080, 1920], [1080, 1350]], resolutionLabel: 'Кадр 1080×1920 или 1080×1350',
    fpsRange: [24, 60], fpsLabel: '24–60 кадров/с', minSec: 5, maxSec: 15, audioRequired: false,
  },
  v5: {
    id: 'v5', label: 'V5 · Для сайта / презентации · 10–30 с', service: 'v5',
    resolutions: [[1920, 1080], [1080, 1920]], resolutionLabel: 'Кадр 1920×1080 или 1080×1920',
    fpsRange: [24, 60], fpsLabel: '24–60 кадров/с', minSec: 10, maxSec: 30, audioRequired: false,
  },
  v6: {
    id: 'v6', label: 'V6 · Мини-ролик · 5–60 с', service: 'v6',
    resolutions: [[1080, 1920]], resolutionLabel: 'Кадр 1080×1920',
    fpsRange: [24, 60], fpsLabel: '24–60 кадров/с', minSec: 5, maxSec: 60, audioRequired: true,
  },
}

export function qaProfile(value) {
  if (value && typeof value === 'object' && value.resolutions) return value
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (raw && QA_PROFILES[raw]) return QA_PROFILES[raw]
  const service = canonicalServiceId(raw)
  if (service) {
    const found = Object.values(QA_PROFILES).find((profile) => profile.service === service)
    if (found) return found
  }
  return QA_PROFILES.reel
}

export function publicQaProfiles() {
  return Object.values(QA_PROFILES).map((profile) => ({
    id: profile.id,
    label: profile.label,
    service: profile.service,
    resolutionLabel: profile.resolutionLabel,
    fpsLabel: profile.fpsLabel,
    minSec: profile.minSec,
    maxSec: profile.maxSec,
    audioRequired: profile.audioRequired,
  }))
}
