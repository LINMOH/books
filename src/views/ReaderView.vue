<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import ePub from 'epubjs'
import { bookById, bookFileUrl, loadLibrary } from '../lib/library'
import type { Book } from '../types'

interface TocItem {
  label: string
  href: string
  depth: number
}

const route = useRoute()
const book = ref<Book | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const message = ref('')
const toc = ref<TocItem[]>([])
const tocOpen = ref(false)
const currentHref = ref('')
const progress = ref(0)

const hostRef = ref<HTMLElement | null>(null)
let epubBook: any = null
let rendition: any = null
let currentLocation: any = null

const isPdf = computed(() => book.value?.format === 'pdf')
const fileUrl = computed(() => (book.value ? bookFileUrl(book.value) : ''))

function flattenToc(items: any[], depth = 0, out: TocItem[] = []): TocItem[] {
  for (const item of items || []) {
    if (item.label && item.href) out.push({ label: item.label, href: item.href, depth })
    if (item.subitems?.length) flattenToc(item.subitems, depth + 1, out)
  }
  return out
}

function updateProgress() {
  if (!epubBook || !currentLocation) return
  try {
    if (epubBook.locations?.length?.()) {
      const pct = epubBook.locations.percentageFromCfi(currentLocation.start.cfi)
      progress.value = Math.round((pct || 0) * 100)
    }
  } catch {
    /* ignore */
  }
}

function fail(err: unknown) {
  status.value = 'error'
  message.value = err instanceof Error ? err.message : String(err)
}

function initEpub(b: Book) {
  try {
    epubBook = ePub(bookFileUrl(b), { openAs: 'directory' })
    rendition = epubBook.renderTo(hostRef.value!, {
      width: '100%',
      height: '100%',
      flow: 'paginated',
      spread: 'auto'
    })
    rendition.themes.default({
      body: { padding: '0 4px', 'line-height': '1.75' }
    })

    rendition
      .display()
      .then(() => {
        status.value = 'ready'
      })
      .catch(fail)

    epubBook.ready
      .then(() => {
        epubBook.loaded.navigation.then((nav: any) => {
          toc.value = flattenToc(nav.toc)
        })
        return epubBook.locations.generate(1200)
      })
      .then(() => updateProgress())
      .catch(() => {})

    rendition.on('relocated', (loc: any) => {
      currentLocation = loc
      currentHref.value = loc?.start?.href || ''
      updateProgress()
    })
  } catch (err) {
    fail(err)
  }
}

onMounted(async () => {
  await loadLibrary()
  const b = bookById(String(route.params.id))
  if (!b) {
    status.value = 'error'
    message.value = '未找到这本书'
    return
  }
  book.value = b
  if (b.format === 'pdf') {
    status.value = 'ready'
    return
  }
  await nextTick()
  initEpub(b)
})

onBeforeUnmount(() => {
  try {
    rendition?.destroy()
    epubBook?.destroy()
  } catch {
    /* ignore */
  }
})

function prev() {
  rendition?.prev()
}
function next() {
  rendition?.next()
}
function goto(href: string) {
  rendition?.display(href)
  currentHref.value = href
  if (window.innerWidth <= 720) tocOpen.value = false
}

function onKey(e: KeyboardEvent) {
  if (isPdf.value) return
  if (e.key === 'ArrowRight') next()
  else if (e.key === 'ArrowLeft') prev()
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="reader">
    <div class="reader-bar">
      <router-link :to="book ? `/book/${book.id}` : '/'" class="icon-btn" title="返回">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </router-link>
      <button v-if="!isPdf" class="icon-btn" title="目录" @click="tocOpen = !tocOpen">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
      <span class="reader-title">{{ book?.title || '加载中…' }}</span>
      <template v-if="!isPdf">
        <button class="icon-btn" title="上一页" @click="prev">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <button class="icon-btn" title="下一页" @click="next">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </template>
      <a v-else class="icon-btn" :href="fileUrl" target="_blank" rel="noopener" title="新窗口打开">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
          <polyline points="15 3 21 3 21 9" />
          <line x1="10" y1="14" x2="21" y2="3" />
        </svg>
      </a>
    </div>

    <div class="reader-main">
      <aside v-if="!isPdf && tocOpen" class="reader-toc">
        <div class="toc-title">目录</div>
        <button
          v-for="(t, i) in toc"
          :key="i"
          class="toc-item"
          :class="{ active: currentHref === t.href }"
          :style="{ paddingLeft: `${12 + t.depth * 14}px` }"
          @click="goto(t.href)"
        >
          {{ t.label }}
        </button>
      </aside>

      <iframe v-if="isPdf" class="pdf-frame" :src="fileUrl" />

      <div v-else ref="hostRef" class="epub-host">
        <div v-if="status === 'loading'" class="reader-msg">
          <div class="spinner" />
          <span>正在加载书籍…</span>
        </div>
        <div v-else-if="status === 'error'" class="reader-msg">
          <strong>无法打开这本书</strong>
          <span>{{ message }}</span>
          <span>请确认已通过本地服务（npm run dev / npm run preview）访问本站。</span>
        </div>
      </div>
    </div>

    <div v-if="!isPdf" class="progress"><i :style="{ width: progress + '%' }" /></div>
  </div>
</template>
