import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { apiClient, ApiService, ApiError } from '@/services/api';
import { useToast } from 'vue-toastification';
import { clearLegacy, clearLogin, loginChallenge, LOGOUT, saveLogin, signedOutElsewhere } from '@/lib/loginSession';
import router from '@/router';

export interface User {
  id: number;
  social_id: string;
  social_provider: string;
  name: string;
  email: string;
  avatar_url?: string;
  is_admin?: boolean;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export const useAuthStore = defineStore('auth', () => {
  clearLegacy();
  if (signedOutElsewhere()) clearLogin(false);
  const user = ref<User | null>(null);
  const token = ref<string | null>(null);
  const toast = useToast();
  const isAuthenticated = computed(() => !!token.value && !!user.value);
  const isAdmin = computed(() => user.value?.is_admin === true);

  try {
    const saved = sessionStorage.getItem('auth_token');
    const profile = sessionStorage.getItem('user');
    if (saved && profile) {
      user.value = JSON.parse(profile);
      token.value = saved;
    }
  } catch {
    clearLogin();
  }

  function setSession(profile: User, access: string) {
    saveLogin(access, profile);
    user.value = profile;
    token.value = access;
  }

  function syncLogout() {
    if (!signedOutElsewhere()) return;
    clearLogin(false);
    user.value = null;
    token.value = null;
    window.location.replace('/login');
  }
  window.addEventListener('storage', event => {
    if (event.key === LOGOUT) syncLogout();
  });
  window.addEventListener('pageshow', syncLogout);

  async function mockLogin(mockData?: { id?: string; name?: string; email?: string }) {
    const { data } = await apiClient.post('/auth/mock', mockData || {});
    setSession(data.user, data.tokens.access);
    toast.success(`歡迎，${data.user.name}！`);
  }

  async function login(provider: 'facebook' | 'google' | 'line') {
    const challenge = await loginChallenge();
    window.location.assign(apiClient.defaults.baseURL + '/auth/' + provider + '?challenge=' + challenge);
  }

  async function fetchUserProfile() {
    const current = token.value;
    const { data } = await ApiService.getProfile();
    if (!current || current !== token.value) return;
    user.value = data.data;
    sessionStorage.setItem('user', JSON.stringify(user.value));
  }

  async function logoutAll() {
    await apiClient.post('/auth/logout-all');
    token.value = null;
    user.value = null;
    clearLogin();
    await router.replace('/login');
    toast.success('已撤銷所有裝置的登入，包含目前裝置');
  }

  async function logout() {
    const access = token.value;
    token.value = null;
    user.value = null;
    clearLogin();
    const pending = access && ApiService.logout(access).then(() => true, error =>
      error instanceof ApiError && error.status === 401);
    await router.replace('/login');
    if (pending && !await pending) {
      toast.warning('本機已登出，但無法確認伺服器撤銷。原登入憑證最長 15 分鐘後失效。');
      return;
    }
    toast.success('已成功登出');
  }

  // 檢查權限
  const hasPermission = (requiredRole?: 'admin' | 'organizer') => {
    if (requiredRole === 'admin') {
      return isAdmin.value;
    }
    return isAuthenticated.value;
  };

  return {
    user,
    token,
    isAuthenticated,
    isAdmin,
    login,
    mockLogin,
    logout,
    logoutAll,
    fetchUserProfile,
    hasPermission,
    setSession,
  };
});
