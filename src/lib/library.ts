import { ref } from 'vue'
import type { Book, Library } from '../types'

const library = ref<Library | null>(null)
let pending: Promise<Library> | null = null

/** 单例加载 library.json */
export function loadLibrary(): Promise<Library> {
  if (library.value) return Promise.resolve(library.value)
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}library.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`加载书库数据失败：${r.status}`)
        return r.json()
      })
      .then((data: Library) => {
        library.value = data
        return data
      })
  }
  return pending
}

export function useLibrary() {
  return { library, loadLibrary }
}

/**
 * 封面缩略图地址。
 * library.json 里存的是根路径绝对地址（/covers/xxx.jpg），
 * 部署在子路径（如 GitHub Pages 的 /<repo>/）时必须补上 BASE_URL。
 */
export function coverUrl(cover: string | null): string {
  if (!cover) return ''
  return `${import.meta.env.BASE_URL}${cover.replace(/^\//, '')}`
}

/** 书籍原始文件地址（epub 为目录，需以 / 结尾） */
export function bookFileUrl(book: Book): string {
  // 本地由 dev/preview 服务读取 books/；线上可通过 VITE_BOOKS_BASE
  // 指向托管书籍原文的地址（如 GitHub raw），避开 Pages 的 1GB 限制。
  const booksBase = import.meta.env.VITE_BOOKS_BASE || `${import.meta.env.BASE_URL}books/`
  const url = `${booksBase}${encodeURIComponent(book.path)}`
  return book.format === 'epub' ? `${url}/` : url
}

export function bookById(id: string): Book | undefined {
  return library.value?.books.find((b) => b.id === id)
}

export function booksInSeries(name: string): Book[] {
  return (library.value?.books || []).filter((b) => b.series === name)
}
