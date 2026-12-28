import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { loadAndApplyRuntimeConfig } from '@/config/runtimeConfig';
import { hydrateCloudData } from '@/core/cloudDataSync';
import App from './App.vue';
import './style.css';

loadAndApplyRuntimeConfig();
void hydrateCloudData();

const app = createApp(App);
app.use(createPinia());
app.mount('#app');
