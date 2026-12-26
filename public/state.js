// Общее состояние интерфейса AI Video Maker и подтверждение выхода с несохранёнными правками.

import { askConfirm } from './lib.js'

export const state = {
  view: 'projects',
  dirty: false,
  projects: null,
  project: null,
  projectMessage: null,
  saveLabel: 'Сохранить',
  targetDraft: null,
  styleDraft: null,
  styles: [],
  shotTypes: [],
  shotTypeGroups: [],
  orderFormOpen: false,
  orderExampleId: null,
  shotCompact: false,
  settingsOpen: true,
  shotQuery: '',
  shotStatus: 'all',
  videos: [],
  qa: null,
  qaProfiles: [],
  qaProfileId: 'reel',
}

export function setActiveNav(view) {
  document.getElementById('nav-projects')?.classList.toggle('active', view === 'projects')
  document.getElementById('nav-qa')?.classList.toggle('active', view === 'qa')
}

export async function confirmLeave() {
  if (!state.dirty) return true
  return askConfirm({
    title: 'Уйти без сохранения?',
    text: 'В шот-листе есть несохранённые правки. Если уйти сейчас, они пропадут.',
    confirmText: 'Уйти без сохранения',
    cancelText: 'Остаться',
    danger: true,
  })
}
