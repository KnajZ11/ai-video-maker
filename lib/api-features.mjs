// API новых инструментов: генерации, ревью, ассеты, примеры, экспорт плана, задания.

import { ROOT, ValidationError } from './paths.mjs'
import { openProjectFolder } from './agent-edit.mjs'
import { sendJson, readJson, actorOf } from './http.mjs'
import { readProjectTask } from './tasks.mjs'
import { readGenerations, addGeneration, removeGeneration } from './generations.mjs'
import { addReview, updateReview, removeReview } from './reviews.mjs'
import { listProjectAssets } from './assets.mjs'
import { listExamples, createExample, useExample } from './examples.mjs'
import { buildPlanMarkdown, buildPlanHtml } from './export-plan.mjs'
import { renderPdfFromHtml } from './pdf-export.mjs'

async function apiGenerations(req, res, url, route) {
  if (route === 'GET /api/generations') {
    const { abs } = openProjectFolder(ROOT, url.searchParams.get('rel') || '')
    sendJson(res, 200, readGenerations(abs))
    return true
  }
  if (route === 'POST /api/generations') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    sendJson(res, 201, addGeneration(ROOT, rel, body))
    return true
  }
  if (route === 'DELETE /api/generations') {
    const rel = url.searchParams.get('rel') || ''
    sendJson(res, 200, removeGeneration(ROOT, rel, url.searchParams.get('id') || ''))
    return true
  }
  return false
}

async function apiReviews(req, res, url, route) {
  if (route === 'POST /api/reviews') {
    const rel = url.searchParams.get('rel') || ''
    const body = await readJson(req)
    sendJson(res, 201, addReview(ROOT, rel, body, actorOf(req, 'owner', body)))
    return true
  }
  if (route === 'PATCH /api/reviews') {
    const rel = url.searchParams.get('rel') || ''
    sendJson(res, 200, updateReview(ROOT, rel, await readJson(req)))
    return true
  }
  if (route === 'DELETE /api/reviews') {
    const rel = url.searchParams.get('rel') || ''
    sendJson(res, 200, removeReview(ROOT, rel, url.searchParams.get('id') || ''))
    return true
  }
  return false
}

async function apiExamples(req, res, url, route) {
  if (route === 'GET /api/examples') {
    sendJson(res, 200, { ok: true, examples: listExamples(ROOT) })
    return true
  }
  if (route === 'POST /api/examples') {
    const rel = url.searchParams.get('rel') || ''
    sendJson(res, 201, createExample(ROOT, rel, await readJson(req)))
    return true
  }
  if (route === 'POST /api/examples/use') {
    sendJson(res, 201, useExample(ROOT, await readJson(req)))
    return true
  }
  return false
}

function apiExport(res, url) {
  const rel = url.searchParams.get('rel') || ''
  const format = (url.searchParams.get('format') || 'md').toLowerCase()
  if (format === 'md') {
    const text = buildPlanMarkdown(ROOT, rel)
    res.writeHead(200, {
      'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="shotlist-plan.md"', 'Cache-Control': 'no-store',
    })
    res.end(text)
    return
  }
  if (format === 'pdf') {
    const html = buildPlanHtml(ROOT, rel)
    let buffer
    try {
      buffer = renderPdfFromHtml(html)
    } catch (error) {
      throw new ValidationError(`PDF не собрался: ${error.message}`)
    }
    res.writeHead(200, {
      'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="shotlist-plan.pdf"',
      'Content-Length': buffer.length, 'Cache-Control': 'no-store',
    })
    res.end(buffer)
    return
  }
  throw new ValidationError('формат экспорта: md или pdf')
}

export async function handleFeatureApi(req, res, url, route) {
  if (route === 'GET /api/task') {
    const rel = url.searchParams.get('rel') || ''
    sendJson(res, 200, { ok: true, ...readProjectTask(ROOT, rel, url.searchParams.get('name') || '') })
    return true
  }
  if (route === 'GET /api/assets') {
    const rel = url.searchParams.get('rel') || ''
    sendJson(res, 200, { ok: true, ...listProjectAssets(ROOT, rel) })
    return true
  }
  if (route === 'GET /api/export') {
    apiExport(res, url)
    return true
  }
  if (route.startsWith('GET /api/generations') || route.startsWith('POST /api/generations') || route.startsWith('DELETE /api/generations')) {
    return apiGenerations(req, res, url, route)
  }
  if (route.startsWith('POST /api/reviews') || route.startsWith('PATCH /api/reviews') || route.startsWith('DELETE /api/reviews')) {
    return apiReviews(req, res, url, route)
  }
  if (route.startsWith('GET /api/examples') || route.startsWith('POST /api/examples')) {
    return apiExamples(req, res, url, route)
  }
  return false
}
