<script setup lang="ts">
import { ref } from 'vue';
import { useAuthStore } from '@/core/authStore';

const auth = useAuthStore();
const mode = ref<'login' | 'register'>('login');
const username = ref('');
const password = ref('');
const confirmPassword = ref('');
const errorMsg = ref('');

async function handleSubmit(): Promise<void> {
  errorMsg.value = '';
  const u = username.value.trim();
  const p = password.value;
  if (!u || !p) {
    errorMsg.value = '请输入账号和密码';
    return;
  }
  if (mode.value === 'register') {
    if (p !== confirmPassword.value) {
      errorMsg.value = '两次输入的密码不一致';
      return;
    }
    const res = await auth.register(u, p);
    if (!res.ok) errorMsg.value = res.error || '注册失败';
  } else {
    const res = await auth.login(u, p);
    if (!res.ok) errorMsg.value = res.error || '登录失败';
  }
}

async function quickLogin(u: string, p: string): Promise<void> {
  errorMsg.value = '';
  username.value = u;
  password.value = p;
  mode.value = 'login';
  const res = await auth.login(u, p);
  if (!res.ok) errorMsg.value = res.error || '快捷登录失败';
}
</script>

<template>
  <div class="login-backdrop">
    <div class="login-card">
      <div class="login-top">
        <span class="dot"></span>
        <span>SHD CLOUD AUTH // 战区身份认证</span>
      </div>

      <h2 class="login-title">废土余生 · 云端存档系统</h2>
      <p class="login-sub">
        登录后自动同步云端仓库、任务进度与装备；管理员账号可管理全服玩家存档及开发配置。
      </p>

      <div class="tab-row">
        <button
          type="button"
          class="tab-btn"
          :class="{ active: mode === 'login' }"
          @click="mode = 'login'; errorMsg = ''"
        >
          账号登录
        </button>
        <button
          type="button"
          class="tab-btn"
          :class="{ active: mode === 'register' }"
          @click="mode = 'register'; errorMsg = ''"
        >
          注册新账号
        </button>
      </div>

      <form class="login-form" @submit.prevent="handleSubmit">
        <label class="field">
          <span>特勤代号（用户名）</span>
          <input
            v-model="username"
            type="text"
            placeholder="2~20位字母、数字或中文"
            autocomplete="username"
          />
        </label>

        <label class="field">
          <span>访问密钥（密码）</span>
          <input
            v-model="password"
            type="password"
            placeholder="至少 4 位密码"
            autocomplete="current-password"
          />
        </label>

        <label v-if="mode === 'register'" class="field">
          <span>确认密码</span>
          <input
            v-model="confirmPassword"
            type="password"
            placeholder="再次输入密码"
            autocomplete="new-password"
          />
        </label>

        <div v-if="errorMsg" class="err-box">{{ errorMsg }}</div>

        <button type="submit" class="submit-btn" :disabled="auth.authLoading">
          {{ auth.authLoading ? '认证中...' : mode === 'login' ? '接入战区 // LOGIN' : '创建档案 // REGISTER' }}
        </button>
      </form>

      <div class="quick-bar">
        <span class="q-title">本地调试快捷登录：</span>
        <button
          type="button"
          class="q-btn admin"
          :disabled="auth.authLoading"
          @click="quickLogin('admin', 'admin123')"
        >
          👑 管理员 (admin)
        </button>
        <button
          type="button"
          class="q-btn"
          :disabled="auth.authLoading"
          @click="quickLogin('player1', '123456')"
        >
          🎖️ 玩家 (player1)
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: rgba(6, 8, 12, 0.86);
  backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  overflow-y: auto;
}
.login-card {
  width: min(440px, 95vw);
  max-height: 95dvh;
  overflow-y: auto;
  background: rgba(12, 16, 22, 0.96);
  border: 1px solid rgba(175, 192, 212, 0.25);
  border-top: 2px solid #ff7a00;
  clip-path: polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  padding: 20px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: #e8eef5;
}
.login-top {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: monospace;
  font-size: 11px;
  font-weight: 800;
  color: #ff9529;
  letter-spacing: 0.08em;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ff7a00;
  box-shadow: 0 0 8px #ff7a00;
}
.login-title {
  margin: 0;
  font-size: 20px;
  font-weight: 900;
}
.login-sub {
  margin: 0;
  font-size: 12px;
  color: #9bb0c4;
  line-height: 1.5;
}
.tab-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.tab-btn {
  padding: 8px;
  background: rgba(18, 24, 32, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.2);
  color: #9bb0c4;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.tab-btn.active {
  border-color: #ff7a00;
  background: rgba(255, 122, 0, 0.16);
  color: #ff9f40;
}
.login-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  color: #b4c2d0;
}
.field input {
  padding: 9px 10px;
  background: #0a0d12;
  border: 1px solid #2c3846;
  color: #f1f5f9;
  font-size: 13px;
  outline: none;
}
.field input:focus {
  border-color: #ff8c1a;
}
.err-box {
  padding: 7px 10px;
  background: rgba(255, 59, 48, 0.16);
  border: 1px solid rgba(255, 59, 48, 0.55);
  color: #ff8e88;
  font-size: 12px;
}
.submit-btn {
  padding: 10px 14px;
  background: linear-gradient(135deg, #ff7a00 0%, #d95d00 100%);
  border: 1px solid rgba(255, 160, 60, 0.65);
  color: #0b0d10;
  font-size: 13px;
  font-weight: 900;
  cursor: pointer;
}
.submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.quick-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px dashed rgba(175, 192, 212, 0.2);
}
.q-title {
  font-size: 11px;
  color: #8c9bae;
}
.q-btn {
  padding: 5px 9px;
  font-size: 11px;
  font-weight: 700;
  background: rgba(20, 27, 36, 0.9);
  border: 1px solid rgba(175, 192, 212, 0.28);
  color: #dce4ee;
  cursor: pointer;
}
.q-btn.admin {
  border-color: rgba(243, 198, 79, 0.6);
  color: #f3c64f;
}
</style>
