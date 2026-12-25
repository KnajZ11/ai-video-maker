#!/usr/bin/env node
// CLI агента для AI Video Maker: правка проекта с проверкой ревизии, превью, история, откат и повтор.
// Пример: node pult-edit.mjs preview "Заказы/2026-12-24-01"
// Полная справка: node pult-edit.mjs --help

import { runCli } from './lib/pult-cli.mjs'

process.exitCode = await runCli(process.argv.slice(2))
