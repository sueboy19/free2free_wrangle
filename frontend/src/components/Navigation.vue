<template>
  <nav class="sticky top-0 z-50 border-b border-gray-200/80 bg-[#fffcf7]" aria-label="主選單" @keydown.esc="closeMenu">
    <div class="page-width flex h-16 items-center justify-between gap-2 md:h-[76px]">
      <router-link to="/" aria-label="Free2Free 買一送一揪團" class="flex shrink-0 items-center gap-1.5"
        @click="menuOpen = false">
        <img src="/coffee.svg" width="48" height="45" alt="" class="w-10 lg:w-12" />
        <span class="wordmark">Free<span class="text-primary-500">2</span>Free</span>
      </router-link>

      <div class="flex items-center gap-3 sm:gap-6 lg:gap-10">
        <div class="items-center gap-4 lg:gap-8" :class="authStore.isAuthenticated ? 'hidden md:flex' : 'flex'">
          <router-link v-for="link in links" :key="link.to" :to="link.to" class="nav-link"
            :class="{ 'hidden md:flex': link.to !== '/matches', 'is-active': isCurrent(link.to) }">
            {{ link.label }}
            <span v-if="alerts && link.to === '/notifications'" aria-label="有未讀資安通知" class="ml-1 size-2 rounded-full bg-red-600"></span>
          </router-link>
        </div>
        <router-link v-if="!authStore.isAuthenticated" to="/login"
          class="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-900 px-3 text-sm font-bold text-white transition-colors hover:bg-primary-700 sm:gap-2 sm:px-6 sm:text-base">
          <UiIcon name="user" class="size-[18px] max-[359px]:hidden" />登入
        </router-link>
        <template v-else>
          <button type="button" class="btn-secondary hidden rounded-full px-4 py-2 text-sm md:inline-flex"
            @click="authStore.logout">登出</button>
          <button ref="menuButton" type="button" class="grid size-11 place-items-center rounded-full hover:bg-primary-50 md:hidden"
            aria-label="選單" aria-controls="mobile-navigation" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
            <UiIcon :name="menuOpen ? 'close' : 'menu'" class="size-6" />
            <span v-if="alerts" class="absolute ml-7 mt-[-24px] size-2 rounded-full bg-red-600"></span>
          </button>
        </template>
      </div>
    </div>
    <div v-if="authStore.isAuthenticated" v-show="menuOpen" id="mobile-navigation"
      class="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-gray-100 p-3 md:hidden">
      <router-link v-for="link in links" :key="link.to" :to="link.to"
        class="block rounded-xl px-4 py-3 font-semibold hover:bg-gray-50"
        :class="{ 'bg-primary-50 text-primary-700': isCurrent(link.to) }" @click="menuOpen = false">
        {{ link.label }}
        <span v-if="alerts && link.to === '/notifications'" class="ml-1 text-xs text-red-700">新告警</span>
      </router-link>
      <button type="button" class="w-full rounded-xl px-4 py-3 text-left font-semibold text-gray-600 hover:bg-red-50"
        @click="menuOpen = false; authStore.logout()">登出</button>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { apiClient } from '@/services/api';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import UiIcon from './UiIcon.vue';

const authStore = useAuthStore();
const alerts = ref(false);
let timer: number | undefined;
async function refreshAlerts() {
  if (!authStore.isAdmin || document.hidden) return;
  try {
    const { data } = await apiClient.get('/admin/security');
    alerts.value = !!data.data[0]?.unread;
  } catch { /* The inbox shows errors and provides a retry. */ }
}
onMounted(() => {
  if (!authStore.isAdmin) return;
  void refreshAlerts();
  timer = window.setInterval(refreshAlerts, 60000);
  window.addEventListener('security-read', refreshAlerts);
});
onUnmounted(() => {
  window.clearInterval(timer);
  window.removeEventListener('security-read', refreshAlerts);
});
const route = useRoute();
const menuOpen = ref(false);
const menuButton = ref<HTMLButtonElement | null>(null);
const links = computed(() => {
  const items = [
    { to: '/', label: '首頁' },
    { to: '/matches', label: '揪團列表' },
  ];
  if (authStore.isAuthenticated) {
    items.push(
      { to: '/my-matches', label: '我的揪團' },
      { to: '/profile', label: '個人資料' },
      { to: '/notifications', label: '站內通知' },
    );
    if (authStore.isAdmin) items.push({ to: '/admin', label: '管理後台' });
  } else {
    items.push({ to: '/matches/create', label: '發起揪團' });
  }
  return items;
});

function isCurrent(path: string) {
  return route.path === path || (path === '/matches' && route.name === 'MatchDetails');
}

function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  menuButton.value?.focus();
}
</script>

<style scoped>
.wordmark {
  @apply text-[21px] font-black tracking-[-0.055em] text-gray-900 sm:text-[25px] lg:text-[29px];
  font-family: 'Arial Rounded MT Bold', 'Arial Black', system-ui, sans-serif;
}

.nav-link {
  @apply relative min-h-11 content-center items-center whitespace-nowrap text-sm font-bold text-gray-700 transition-colors hover:text-primary-600 lg:text-base;
}

.is-active {
  @apply text-primary-600;
}

@media (min-width: 768px) {
  .is-active::after {
    content: '';
    @apply absolute inset-x-1 bottom-0 h-[3px] rounded-full bg-primary-500;
  }
}

@media (max-width: 359px) {
  .wordmark { font-size: 17px; }
}
</style>
