<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useLibrary } from './lib/library'

const route = useRoute()
const { library, loadLibrary } = useLibrary()

onMounted(loadLibrary)

const total = computed(() => library.value?.stats.total ?? 0)
</script>

<template>
  <header v-if="!route.meta.fullscreen" class="app-header">
    <div class="container">
      <router-link to="/" class="brand">
        <span class="cn">书库</span>
        <span class="en">Library</span>
      </router-link>
      <div class="header-spacer" />
      <span v-if="total" class="header-stat">共 {{ total }} 本</span>
      <a class="header-link" href="https://linmohan.net" target="_blank" rel="noopener">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
        我的主页
      </a>
    </div>
  </header>
  <router-view />
</template>
