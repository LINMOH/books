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

/** 书籍原始文件地址（epub 为目录，需以 / 结尾） */
export function bookFileUrl(book: Book): string {
  const base = `${import.meta.env.BASE_URL}books/${encodeURIComponent(book.path)}`
  return book.format === 'epub' ? `${base}/` : base
}

export function bookById(id: string): Book | undefined {
  return library.value?.books.find((b) => b.id === id)
}

export function booksInSeries(name: string): Book[] {
  return (library.value?.books || []).filter((b) => b.series === name)
}
