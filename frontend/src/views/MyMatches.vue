<template>
  <div>
    <Navigation />
    <main class="page-width py-6 sm:py-10">
      <h1 class="mb-6 text-2xl font-black sm:text-3xl">我的揪團</h1>
      <div role="tablist" aria-label="揪團分類" class="mb-6 grid grid-cols-3 border-b border-gray-200 sm:flex sm:gap-6">
        <button v-for="(tab, index) in tabs" :id="`tab-${tab.key}`" :key="tab.key" type="button" role="tab"
          :data-test="`tab-${tab.key}`" aria-controls="matches-panel" :aria-selected="index === activeIndex"
          :tabindex="index === activeIndex ? 0 : -1"
          class="min-h-12 border-b-[3px] py-2 text-sm font-bold transition-colors sm:px-4 sm:text-base"
          :class="index === activeIndex ? 'border-primary-500 text-primary-700' : 'border-transparent text-gray-600 hover:text-primary-700'"
          @click="activeIndex = index" @keydown.right.prevent="switchTab(index + 1)" @keydown.left.prevent="switchTab(index - 1)"
          @keydown.home.prevent="switchTab(0)" @keydown.end.prevent="switchTab(tabs.length - 1)">
          {{ tab.title }} <span class="inline-block">({{ tab.items.length }})</span>
        </button>
      </div>

      <section id="matches-panel" role="tabpanel" :aria-labelledby="`tab-${activeTab.key}`">
        <div v-if="loading" role="status" class="py-12 text-center">
          <div class="spinner mx-auto mb-4 size-9"></div>載入中…
        </div>
        <div v-else-if="error" class="card text-center" role="alert">
          <p class="mb-4">{{ error }}</p>
          <button type="button" class="btn-secondary" @click="loadMatches">重試</button>
        </div>
        <div v-else-if="!activeTab.items.length" class="py-10 text-center">
          <CoffeeCup class="mx-auto mb-4 w-28" />
          <p class="text-lg text-gray-600">{{ activeTab.empty }}</p>
          <router-link v-if="activeTab.key === 'organizing'" to="/matches/create" class="btn-primary mt-5">
            <UiIcon name="plus" />發起第一個揪團
          </router-link>
          <router-link v-else-if="activeTab.key === 'participating'" to="/matches" class="btn-primary mt-5">
            瀏覽揪團
          </router-link>
        </div>
        <div v-else class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <article v-for="match in activeTab.items" :key="match.id"
            class="card flex flex-col transition-shadow hover:shadow-card-hover">
            <div class="mb-3 flex items-start justify-between gap-2">
              <h3 class="text-lg font-extrabold">{{ match.activity?.title }}</h3>
              <span class="badge shrink-0" :class="statusClass(match)">{{ statusLabel(match) }}</span>
            </div>
            <p class="mb-4 text-sm text-gray-600">{{ match.activity?.description }}</p>
            <div class="mt-auto space-y-3 text-sm text-gray-600">
              <div class="flex items-center gap-2">
                <UiIcon name="pin" />{{ match.activity?.location?.name || formatMeetingRegion(match.meeting_city, match.meeting_district) }}
              </div>
              <div class="flex items-center gap-2"><UiIcon name="clock" />{{ formatMatchTime(match.match_time) }}</div>
              <div v-if="activeTab.key !== 'organizing'" class="flex items-center gap-2">
                <UiIcon name="user" />{{ match.organizer_id === authStore.user?.id ? '主揪' : '主揪 ' + (match.organizer?.name || '未知') }}
              </div>
            </div>
            <router-link :to="{ name: 'MatchDetails', params: { id: match.id }, hash: match.pending_review_count ? '#match-reviews' : '' }"
              :class="match.pending_review_count ? 'btn-primary' : 'btn-secondary'" class="mt-5 text-sm">
              {{ match.pending_review_count ? `去評價 (${match.pending_review_count})` : activeTab.key === 'organizing' ? '管理揪團' : '查看詳情' }}
            </router-link>
          </article>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { participationLabel } from '@/lib/participation';
import { formatMatchTime, formatMeetingRegion, type Match } from '@/lib/matches';
import { useAuthStore } from '@/stores/auth';
import ApiService from '@/services/api';
import Navigation from '@/components/Navigation.vue';
import UiIcon from '@/components/UiIcon.vue';
import CoffeeCup from '@/components/CoffeeCup.vue';

const authStore = useAuthStore();
const loading = ref(true);
const error = ref('');
const activeIndex = ref(0);
const matches = ref<Match[]>([]);
const tabs = computed(() => [
  {
    key: 'organizing', title: '我發起的', empty: '您還沒有發起過揪團',
    items: matches.value.filter(m => m.status === 'open' && m.organizer_id === authStore.user?.id),
  },
  {
    key: 'participating', title: '我參與的', empty: '您還沒有參與任何揪團',
    items: matches.value.filter(m => m.status === 'open' && m.participation_status),
  },
  {
    key: 'history', title: '歷史揪團', empty: '沒有歷史揪團記錄',
    items: matches.value.filter(m => m.status !== 'open'),
  },
]);
const activeTab = computed(() => tabs.value[activeIndex.value]);

function switchTab(index: number) {
  activeIndex.value = (index + tabs.value.length) % tabs.value.length;
  document.getElementById(`tab-${activeTab.value.key}`)?.focus();
}

function statusLabel(match: Match) {
  if (match.status === 'cancelled') return '已取消';
  if (match.status === 'completed' && match.participation_status === 'approved') return '已完成';
  return participationLabel(match.participation_status) || (match.status === 'open' ? '進行中' : '已完成');
}

function statusClass(match: Match) {
  if (match.status !== 'open' || match.participation_status === 'withdrawn') return 'bg-gray-100 text-gray-700';
  if (match.participation_status === 'pending') return 'badge-warning';
  if (match.participation_status === 'rejected') return 'badge-danger';
  return 'badge-success';
}

async function loadMatches() {
  loading.value = true;
  error.value = '';
  try {
    const { data } = await ApiService.getMyMatches();
    matches.value = data.data;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '載入揪團失敗';
  } finally {
    loading.value = false;
  }
}

onMounted(loadMatches);
</script>
