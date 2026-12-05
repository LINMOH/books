<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import BookCard from '../components/BookCard.vue'
import { useLibrary } from '../lib/library'

const { library, loadLibrary } = useLibrary()
const route = useRoute()

const query = ref('')
const type = ref((route.query.type as string) || '全部')
const series = ref((route.query.series as string) || '全部')
const sort = ref('default')

onMounted(loadLibrary)

const types = computed(() => ['全部', ...(library.value?.stats.types || [])])
const seriesList = computed(() => library.value?.series || [])

const filtered = computed(() => {
  const books = library.value?.books || []
  const q = query.value.trim().toLowerCase()
  let list = books
  if (type.value !== '全部') list = list.filter((b) => b.type === type.value)
  if (series.value !== '全部') list = list.filter((b) => b.series === series.value)
  if (q) {
    list = list.filter((b) =>
      [b.title, b.author, b.series, b.rawTitle].filter(Boolean).some((v) => v!.toLowerCase().includes(q))
    )
  }
  if (sort.value === 'title') {
    list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'zh'))
  } else if (sort.value === 'size') {
    list = [...list].sort((a, b) => b.size - a.size)
  }
  return list
})

function pickSeries(name: string) {
  series.value = series.value === name ? '全部' : name
}

const generatedAt = computed(() => {
  const d = library.value?.generatedAt
  if (!d) return ''
  const dt = new Date(d)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
})
</script>

<template>
  <main class="container">
    <section class="hero">
      <h1>书库</h1>
      <p v-if="library">
        共 {{ library.stats.total }} 本 · {{ library.stats.seriesCount }} 个系列 · 更新于 {{ generatedAt }}
      </p>
      <div class="search-wrap">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input v-model="query" class="search-input" type="search" placeholder="搜索书名、作者或系列…" />
      </div>
    </section>

    <div class="series-row" v-if="seriesList.length">
      <button
        class="series-pill"
        :class="{ active: series === '全部' }"
        @click="series = '全部'"
      >
        全部系列
      </button>
      <button
        v-for="s in seriesList"
        :key="s.name"
        class="series-pill"
        :class="{ active: series === s.name }"
        @click="pickSeries(s.name)"
      >
        {{ s.name }} <span class="count">{{ s.count }}</span>
      </button>
    </div>

    <div class="toolbar">
      <div class="chips">
        <button
          v-for="t in types"
          :key="t"
          class="chip"
          :class="{ active: type === t }"
          @click="type = t"
        >
          {{ t }}
        </button>
      </div>
      <div class="toolbar-spacer" />
      <select v-model="sort" class="select">
        <option value="default">默认排序</option>
        <option value="title">按标题</option>
        <option value="size">按体积</option>
      </select>
    </div>

    <div v-if="series !== '全部'" class="section-title">
      <h2>{{ series }}</h2>
      <span>{{ filtered.length }} 本</span>
    </div>

    <div v-if="filtered.length" class="grid">
      <BookCard v-for="b in filtered" :key="b.id" :book="b" />
    </div>
    <div v-else class="empty">没有找到匹配的书籍</div>
  </main>
</template>
