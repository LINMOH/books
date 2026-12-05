<script setup lang="ts">
import { computed } from 'vue'
import type { Book } from '../types'
import { coverUrl } from '../lib/library'

const props = defineProps<{ book: Book }>()

const sub = computed(() => {
  if (props.book.author) return props.book.author
  if (props.book.volumeLabel) return props.book.volumeLabel
  return props.book.type || ''
})
</script>

<template>
  <router-link :to="`/book/${book.id}`" class="book-card">
    <div class="cover">
      <img v-if="book.cover" :src="coverUrl(book.cover)" :alt="book.title" loading="lazy" />
      <div v-else class="cover-fallback">
        <span class="fb-mark">{{ book.format }}</span>
        <span class="fb-title">{{ book.title }}</span>
      </div>
      <span class="format-tag">{{ book.format === 'pdf' ? 'PDF' : 'EPUB' }}</span>
    </div>
    <div class="meta">
      <div class="title">{{ book.title }}</div>
      <div class="sub">{{ sub }}</div>
    </div>
  </router-link>
</template>
