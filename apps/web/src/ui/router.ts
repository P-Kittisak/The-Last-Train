import { createRouter, createWebHashHistory } from 'vue-router';
import MainMenuView from './views/MainMenuView.vue';
import PlayView from './views/PlayView.vue';

// Hash URLs keep working on static hosts that cannot rewrite paths.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'menu', component: MainMenuView },
    { path: '/play', name: 'play', component: PlayView },
    { path: '/chapters', name: 'chapters', component: () => import('./views/ChaptersView.vue') },
    { path: '/saves', name: 'saves', component: () => import('./views/SavesView.vue') },
    { path: '/collection', name: 'collection', component: () => import('./views/CollectionView.vue') },
    { path: '/achievements', name: 'achievements', component: () => import('./views/AchievementsView.vue') },
    { path: '/settings', name: 'settings', component: () => import('./views/SettingsView.vue') },
    { path: '/account', name: 'account', component: () => import('./views/AccountView.vue') },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
});
