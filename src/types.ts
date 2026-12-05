export interface Book {
  id: string
  format: 'epub' | 'pdf'
  title: string
  rawTitle: string
  series: string | null
  volume: number | null
  volumeLabel: string | null
  order: number
  author: string
  language: string
  type: string
  description: string
  cover: string | null
  path: string
  size: number
  sizeText: string
}

export interface SeriesItem {
  name: string
  type: string
  count: number
  cover: string | null
}

export interface Library {
  generatedAt: string
  stats: {
    total: number
    types: string[]
    seriesCount: number
  }
  series: SeriesItem[]
  books: Book[]
}
