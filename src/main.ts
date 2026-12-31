import { createPinia } from 'pinia';
import { createApp } from 'vue';
import { loadAndApplyRuntimeConfig } from '@/config/runtimeConfig';
import { hydrateCloudData } from '@/core/cloudDataSync';
import App from './App.vue';
import './style.css';

loadAndApplyRuntimeConfig();
void hydrateCloudData();

// 拦截浏览器自带右键菜单（不影响输入框文本菜单及 Vue 自定义右键菜单）
window.addEventListener('contextmenu', (e) => {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  ) {
    return;
  }
  e.preventDefault();
});

const app = createApp(App);
app.use(createPinia());
app.mount('#app');
