// Локальный «AI Video Maker»: только 127.0.0.1, без внешних зависимостей и без выхода в сеть.

import http from 'node:http'
import { ConflictError, ValidationError } from './lib/paths.mjs'
import { sendJson, sendText } from './lib/http.mjs'
import { serveStatic } from './lib/static.mjs'
import { handleApi } from './lib/api.mjs'
import { openAppWindow, openBrowser } from './lib/app-window.mjs'

const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT) || 4318

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${HOST}:${PORT}`)
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url, {
        onQuit: () => {
          server.close(() => process.exit(0))
          setTimeout(() => process.exit(0), 500)
        },
      })
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'только чтение')
    let pathname
    try {
      pathname = decodeURIComponent(url.pathname)
    } catch {
      return sendText(res, 400, 'битый адрес')
    }
    if (serveStatic(res, pathname)) return
    sendText(res, 404, 'не найдено')
  } catch (error) {
    if (res.headersSent) return
    if (error instanceof ConflictError) return sendJson(res, 409, { error: error.message, ...error.data })
    if (error instanceof ValidationError) return sendJson(res, 400, { error: error.message })
    console.error('[AI Video Maker] ошибка:', error.message)
    sendJson(res, 500, { error: 'ошибка сервера; подробности — в окне запуска' })
  }
})

function launchRequested(target) {
  if (process.argv.includes('--app')) openAppWindow(target)
  else if (process.argv.includes('--open')) openBrowser(target)
}

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    const url = `http://${HOST}:${PORT}/`
    if (process.argv.includes('--app') || process.argv.includes('--open')) {
      launchRequested(url)
      process.exit(0)
    }
    console.error(`Порт ${PORT} уже занят — возможно, AI Video Maker уже открыт: ${url}`)
  } else {
    console.error('Сервер не запустился:', error.message)
  }
  process.exitCode = 1
})

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/`
  console.log(`AI Video Maker: ${url}`)
  console.log('Остановить: Ctrl+C в этом окне.')
  launchRequested(url)
})
