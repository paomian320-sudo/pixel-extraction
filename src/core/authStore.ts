import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { useGameStore } from '@/core/gameStore';

export type UserRole = 'player' | 'admin';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
}

const TOKEN_KEY = 'pixel_ext_auth_token';

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string>(localStorage.getItem(TOKEN_KEY) || '');
  const user = ref<AuthUser | null>(null);
  const authChecked = ref(false);
  const authLoading = ref(false);
  const serverOnline = ref(true);

  const isLoggedIn = computed(() => Boolean(user.value && token.value));
  const isAdmin = computed(() => user.value?.role === 'admin');

  function setSession(nextToken: string, nextUser: AuthUser): void {
    token.value = nextToken;
    user.value = nextUser;
    localStorage.setItem(TOKEN_KEY, nextToken);
  }

  function clearSession(): void {
    token.value = '';
    user.value = null;
    localStorage.removeItem(TOKEN_KEY);
  }

  async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (token.value) {
      headers.set('Authorization', `Bearer ${token.value}`);
    }
    return fetch(input, { ...init, headers });
  }

  async function initAuth(): Promise<void> {
    if (authChecked.value) return;
    if (!token.value) {
      authChecked.value = true;
      return;
    }
    authLoading.value = true;
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = (await res.json()) as { user: AuthUser };
        user.value = data.user;
        serverOnline.value = true;
        const gameStore = useGameStore();
        await gameStore.loadFromCloud();
      } else {
        clearSession();
      }
    } catch {
      serverOnline.value = false;
    } finally {
      authLoading.value = false;
      authChecked.value = true;
    }
  }

  async function login(username: string, password: string): Promise<{ ok: boolean; error?: string }> {
    authLoading.value = true;
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        return { ok: false, error: data.error || '登录失败' };
      }
      setSession(data.token, data.user);
      serverOnline.value = true;
      const gameStore = useGameStore();
      await gameStore.loadFromCloud();
      return { ok: true };
    } catch {
      serverOnline.value = false;
      return { ok: false, error: '无法连接后端服务器（请确认已启动 npm run dev:all）' };
    } finally {
      authLoading.value = false;
    }
  }

  async function register(
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> {
    authLoading.value = true;
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        return { ok: false, error: data.error || '注册失败' };
      }
      setSession(data.token, data.user);
      serverOnline.value = true;
      const gameStore = useGameStore();
      await gameStore.loadFromCloud();
      return { ok: true };
    } catch {
      serverOnline.value = false;
      return { ok: false, error: '无法连接后端服务器（请确认已启动 npm run dev:all）' };
    } finally {
      authLoading.value = false;
    }
  }

  function logout(): void {
    clearSession();
    const gameStore = useGameStore();
    gameStore.resetToFreshProfile();
  }

  return {
    token,
    user,
    authChecked,
    authLoading,
    serverOnline,
    isLoggedIn,
    isAdmin,
    apiFetch,
    initAuth,
    login,
    register,
    logout,
  };
});
