import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { loadAndApplyRuntimeConfig } from '@/config/runtimeConfig';
import App from './App.vue';
import './style.css';

loadAndApplyRuntimeConfig();

const app = createApp(App);
app.use(createPinia());
app.mount('#app');
