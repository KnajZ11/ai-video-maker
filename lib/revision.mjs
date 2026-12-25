// Ревизия файла проекта: короткий SHA-256 для защиты от одновременной правки владельцем и агентом.

import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export function fileRevision(folderAbs, fileName) {
  const filePath = join(folderAbs, fileName)
  const buffer = readFileSync(filePath)
  const stat = statSync(filePath)
  return {
    revision: createHash('sha256').update(buffer).digest('hex').slice(0, 16),
    updatedAt: stat.mtime.toISOString(),
    bytes: buffer.length,
  }
}
