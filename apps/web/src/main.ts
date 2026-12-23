import '@fontsource/noto-serif-thai/400.css';
import '@fontsource/noto-serif-thai/600.css';
import '@fontsource/shippori-mincho/500.css';
import '@fontsource/shippori-mincho/700.css';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { registerOffline } from './offline/register';
import App from './ui/App.vue';
import { router } from './ui/router';
import './ui/style.css';

createApp(App).use(createPinia()).use(router).mount('#app');
registerOffline();
