import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(fileURLToPath(import.meta.url))
const BOOKS_DIR = path.resolve(ROOT, 'books')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xhtml': 'application/xhtml+xml; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.opf': 'application/oebps-package+xml; charset=utf-8',
  '.ncx': 'application/x-dtbncx+xml; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.pdf': 'application/pdf',
  '.plist': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
}

/**
 * 通过本地静态服务把 `books/` 原始目录挂载到 `/books/**`，
 * 供前端在线阅读器（epub.js 目录模式 / PDF 预览）按需读取，
 * 无需把书籍文件复制进构建产物。
 */
function serveBooks(): Plugin {
  const handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url: string = req.url || ''
    if (!url.startsWith('/books/')) return next()

    const pathname = decodeURIComponent(url.split('?')[0])
    const rel = pathname.slice('/books/'.length)
    const target = path.resolve(BOOKS_DIR, rel)

    if (target !== BOOKS_DIR && !target.startsWith(BOOKS_DIR + path.sep)) {
      res.statusCode = 403
      return res.end('Forbidden')
    }

    let stat: fs.Stats
    try {
      stat = fs.statSync(target)
    } catch {
      res.statusCode = 404
      return res.end('Not found')
    }
    if (stat.isDirectory()) {
      res.statusCode = 404
      return res.end('Not found')
    }

    res.setHeader('Content-Type', MIME[path.extname(target).toLowerCase()] || 'application/octet-stream')
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Cache-Control', 'public, max-age=3600')

    const range = req.headers.range
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range)
      if (m && (m[1] || m[2])) {
        const start = m[1] ? parseInt(m[1], 10) : 0
        const end = m[2] ? parseInt(m[2], 10) : stat.size - 1
        res.statusCode = 206
        res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
        res.setHeader('Content-Length', String(end - start + 1))
        if (req.method === 'HEAD') return res.end()
        return fs.createReadStream(target, { start, end }).pipe(res)
      }
    }

    res.setHeader('Content-Length', String(stat.size))
    if (req.method === 'HEAD') return res.end()
    return fs.createReadStream(target).pipe(res)
  }

  return {
    name: 'serve-books',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    }
  }
}

export default defineConfig({
  // GitHub Pages 项目站点需部署在 /<repo>/ 子路径下，用 BASE_PATH 注入；
  // 本地开发保持默认 '/'。
  base: process.env.BASE_PATH || '/',
  plugins: [vue(), serveBooks()],
  resolve: {
    alias: {
      '@': path.resolve(ROOT, 'src')
    }
  },
  server: {
    port: 5173,
    open: true
  },
  preview: {
    port: 4173,
    open: true
  },
  build: {
    chunkSizeWarningLimit: 1500
  }
})
