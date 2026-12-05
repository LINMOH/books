import type { RouteRecordRaw } from 'vue-router'

export const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'library',
    component: () => import('./views/LibraryView.vue')
  },
  {
    path: '/book/:id',
    name: 'book',
    component: () => import('./views/BookDetailView.vue')
  },
  {
    path: '/read/:id',
    name: 'read',
    component: () => import('./views/ReaderView.vue'),
    meta: { fullscreen: true }
  },
  { path: '/:pathMatch(.*)*', redirect: '/' }
]
