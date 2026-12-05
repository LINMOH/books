<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import BookCard from '../components/BookCard.vue'
import { bookById, bookFileUrl, booksInSeries, coverUrl, loadLibrary } from '../lib/library'
import type { Book } from '../types'

const route = useRoute()
const book = ref<Book | null>(null)
const loading = ref(true)

onMounted(async () => {
  await loadLibrary()
  book.value = bookById(String(route.params.id)) || null
  loading.value = false
})

const siblings = computed(() => {
  if (!book.value?.series) return []
  return booksInSeries(book.value.series).filter((b) => b.id !== book.value!.id)
})

const fileUrl = computed(() => (book.value ? bookFileUrl(book.value) : ''))
</script>

<template>
  <main class="container detail">
    <router-link to="/" class="back-link">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="15 18 9 12 15 6" />
      </svg>
      返回书库
    </router-link>

    <div v-if="loading" class="empty">加载中…</div>
    <div v-else-if="!book" class="empty">未找到这本书</div>

    <template v-else>
      <div class="detail-head">
        <div class="detail-cover">
          <img v-if="book.cover" :src="coverUrl(book.cover)" :alt="book.title" />
          <div v-else class="cover-fallback">
            <span class="fb-mark">{{ book.format }}</span>
            <span class="fb-title">{{ book.title }}</span>
          </div>
        </div>
        <div class="detail-body">
          <h1>{{ book.title }}</h1>
          <div v-if="book.author" class="detail-author">{{ book.author }}</div>
          <div class="detail-tags">
            <span class="tag">{{ book.format === 'pdf' ? 'PDF' : 'EPUB' }}</span>
            <span v-if="book.type" class="tag">{{ book.type }}</span>
            <span v-if="book.volumeLabel" class="tag">{{ book.volumeLabel }}</span>
            <span v-if="book.sizeText" class="tag">{{ book.sizeText }}</span>
            <router-link
              v-if="book.series"
              :to="`/?series=${encodeURIComponent(book.series)}`"
              class="tag link"
            >{{ book.series }}</router-link>
          </div>
          <p v-if="book.description" class="detail-desc">{{ book.description }}</p>
          <div class="detail-actions">
            <router-link class="btn primary" :to="`/read/${book.id}`">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
              在线阅读
            </router-link>
            <a class="btn" :href="fileUrl" :download="book.path" target="_blank" rel="noopener">下载 / 本地打开</a>
          </div>
        </div>
      </div>

      <section v-if="siblings.length" class="series-block">
        <div class="section-title">
          <h2>同系列</h2>
          <span>{{ book.series }}</span>
        </div>
        <div class="series-grid">
          <BookCard v-for="b in siblings" :key="b.id" :book="b" />
        </div>
      </section>
    </template>
  </main>
</template>
