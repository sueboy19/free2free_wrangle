<template>
  <div class="min-h-screen">
    <!-- 導航列 -->
    <Navigation />

    <main class="page-width py-6 sm:py-10">
      <section v-if="!authStore.isAuthenticated" class="matches-hero" aria-labelledby="matches-title">
        <div class="relative z-10 px-4 pt-6 text-center md:px-[5.5%] md:py-9 md:text-left">
          <h1 id="matches-title" class="text-[clamp(1.6rem,7vw,2.5rem)] font-black leading-tight">揪團列表</h1>
          <p class="mt-2 text-sm font-medium text-gray-700 sm:text-base">依地區和日期找夥伴</p>
          <router-link to="/matches/create" class="btn-primary mt-4 rounded-full px-6">
            <UiIcon name="plus" />發起揪團
          </router-link>
        </div>
        <img src="/banner-matches.webp" width="1600" height="900" alt="" class="matches-hero-art" />
      </section>
      <div v-else class="mb-5 flex items-center justify-between gap-3 sm:mb-7">
        <div>
          <h1 class="text-2xl font-black sm:text-3xl">揪團列表</h1>
          <p class="mt-2 text-sm text-gray-600 sm:text-base">依地區和日期找夥伴</p>
        </div>
        <router-link to="/matches/create" class="btn-primary rounded-full px-4 text-sm sm:px-6 sm:text-base">
          <UiIcon name="plus" />發起揪團
        </router-link>
      </div>

      <div class="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-[#fff0d8] px-4 py-3 text-sm text-[#73360d]">
        <strong class="flex items-center gap-2"><UiIcon name="bean" />有效開團 +{{ hostBeans }} 顆</strong>
        <span>見面後雙方確認，參加者也得 {{ guestBeans }} 顆。主揪成功開團 3 次解鎖皇冠橘貓。</span>
        <router-link v-if="authStore.isAuthenticated" to="/?farm=rewards" class="ml-auto inline-flex items-center gap-1 font-bold">看主揪獎勵 <UiIcon name="arrow" class="size-4"/></router-link>
      </div>
      <!-- 搜尋和篩選 -->
      <section aria-label="揪團篩選" class="mb-4">
        <div class="grid grid-cols-2 gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-card sm:p-6 md:grid-cols-4 md:gap-4 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div class="col-span-2 min-w-0 md:col-span-1">
            <label for="match-search" class="label">搜尋</label>
            <div class="relative">
              <input
                id="match-search"
                ref="searchInput"
                v-model="searchQuery"
                maxlength="120"
                type="text"
                class="input pl-10 sm:pl-10"
                placeholder="搜尋活動標題或描述"
              />
              <UiIcon name="search" class="pointer-events-none absolute left-3 top-3.5 text-gray-500" />
            </div>
          </div>
          <MeetingRegionFields v-model:city="selectedCity" v-model:district="selectedDistrict" />
          <div class="col-span-2 min-w-0 md:col-span-1">
            <label for="match-date" class="label">日期（台灣時間）</label>
            <input id="match-date" v-model="selectedDate" type="date" class="input h-12 min-w-0 px-2 sm:px-4" />
          </div>
        </div>
        <div class="mt-3 flex items-center justify-between gap-3" :class="{ 'min-h-11': hasFilters || matches.length }">
          <p role="status" class="text-sm text-gray-600">
            <span v-if="!isLoading && matches.length">已顯示 {{ matches.length }} 筆揪團</span>
          </p>
          <button v-if="hasFilters" type="button" @click="clearFilters"
            class="ml-auto inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-primary-800 hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-700">
            清除篩選
          </button>
        </div>
      </section>

      <!-- 載入狀態 -->
      <div v-if="isLoading" class="py-12 text-center" role="status">
        <div class="spinner h-12 w-12 mx-auto"></div>
        <p class="mt-4 text-gray-600">載入揪團中…</p>
      </div>

      <!-- 揪團列表 -->
      <div v-else-if="!loadError && matches.length === 0" class="py-6 text-center sm:py-10">
        <CoffeeCup class="mx-auto mb-4 w-28" />
        <p class="mb-4 text-lg text-gray-600" role="status">{{ hasFilters ? '沒有符合條件的揪團' : '暫無可用的揪團' }}</p>
        <button v-if="hasFilters" type="button" class="btn-secondary" @click="clearFilters">查看全部揪團</button>
        <router-link v-else to="/matches/create" class="btn-secondary">
          <UiIcon name="plus" />發起第一個揪團
        </router-link>
      </div>

      <div v-else-if="matches.length" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <article v-for="match in matches" :key="match.id"
          class="card flex flex-col transition-shadow hover:shadow-card-hover"
          :class="{ 'border-primary-300': isMyMatch(match) }">
          <div class="mb-4 flex flex-1 flex-col">
            <span v-if="isMyMatch(match)" class="badge-primary mb-3 self-start">
              <UiIcon name="check" class="mr-1 size-4" />你的揪團
            </span>
            <h3 class="mb-2 text-xl font-extrabold">{{ match.activity?.title || '未知活動' }}</h3>
            <p class="mb-4 line-clamp-2 text-sm text-gray-600">{{ match.activity?.description }}</p>
            <PromotionDeadline v-if="match.activity" :ends-at="match.activity.promotion_ends_at" :metadata="match.activity.metadata" class="mb-4" />
            <div class="match-info">
              <div>
                <UiIcon name="pin" />
                <div class="min-w-0">
                  <div>{{ formatMeetingRegion(match.meeting_city, match.meeting_district) }}</div>
                  <div v-if="!match.activity?.store_brand && match.activity?.location?.name" class="truncate text-xs">{{ match.activity.location.name }}</div>
                </div>
              </div>
              <div><UiIcon name="clock" />{{ formatMatchTime(match.match_time) }}</div>
              <div><UiIcon name="user" />主揪 {{ match.organizer?.name || '未知' }}</div>
            </div>
            <HostCredit class="mt-3" :credit="match.host_credit" />
          </div>

          <!-- 操作按鈕 -->
          <div class="flex space-x-3 pt-4 border-t border-gray-100" v-if="match.id">
            <router-link
              :to="`/matches/${match.id}`"
              class="btn-secondary flex-1 px-2 py-2 text-sm"
            >
              查看詳情
            </router-link>
            <router-link
              v-if="!authStore.isAuthenticated && !match.is_full"
              :to="joinLoginRoute(match.id)"
              class="btn-primary flex-1 px-2 py-2 text-sm"
            >登入後報名</router-link>
            <button
              v-else-if="!isMyMatch(match) && !match.participation_status && !match.is_full"
              @click="joinMatch(match.id)"
              :disabled="joiningMatches.has(match.id)"
              class="btn-primary flex-1 px-2 py-2 text-sm"
            >
              {{ joiningMatches.has(match.id) ? '加入中...' : '報名揪團' }}
            </button>
            <span v-else-if="match.is_full && !match.participation_status"
              class="flex-1 rounded-xl bg-gray-50 py-2.5 text-center text-sm font-medium text-gray-600">
              已額滿
            </span>
            <span
              v-if="!isMyMatch(match) && match.participation_status"
              class="flex-1 py-2.5 text-center text-sm font-medium rounded-xl"
              :class="{
                'bg-yellow-50 text-yellow-600': match.participation_status === 'pending',
                'bg-green-50 text-green-600': match.participation_status === 'approved',
                'bg-red-50 text-red-600': match.participation_status === 'rejected',
                'bg-gray-100 text-gray-700': match.participation_status === 'withdrawn',
              }"
            >
              {{ participationLabel(match.participation_status) }}
            </span>
          </div>
        </article>
      </div>
      <div v-if="loadError" class="card mt-6 text-center" role="alert">
        <CoffeeCup class="mx-auto mb-4 w-24" />
        <p class="mb-2 font-bold">暫時無法載入揪團</p>
        <p class="text-sm text-gray-600">{{ loadError }}</p>
        <button type="button" class="btn-secondary mt-3" @click="loadPage(matches.length ? nextCursor : null)">
          重試
        </button>
      </div>
      <div v-else-if="nextCursor" class="mt-8 text-center">
        <button type="button" class="btn-secondary w-full disabled:cursor-wait disabled:opacity-60 sm:w-auto" :disabled="isLoadingMore" @click="loadPage(nextCursor)">
          {{ isLoadingMore ? '載入中…' : '載入更多揪團' }}
        </button>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { participationLabel } from '@/lib/participation';
import CoffeeCup from '@/components/CoffeeCup.vue';
import HostCredit from '@/components/HostCredit.vue';
import { hostBeans, guestBeans } from '../../../shared/farmCollection';
import PromotionDeadline from '@/components/PromotionDeadline.vue';
import UiIcon from '@/components/UiIcon.vue';
import { formatMatchTime, formatMeetingRegion, type Match } from '@/lib/matches';
import { joinLoginRoute } from '@/lib/loginRedirect';
import { useAuthStore } from '@/stores/auth';
import ApiService, { ApiError } from '@/services/api';
import { useToast } from 'vue-toastification';
import Navigation from '@/components/Navigation.vue';
import MeetingRegionFields from '@/components/MeetingRegionFields.vue';

const authStore = useAuthStore();
const toast = useToast();

const matches = ref<Match[]>([]);
const nextCursor = ref<string | null>(null);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref('');
const joiningMatches = ref(new Set<number>());
const searchQuery = ref('');
const searchInput = ref<HTMLInputElement | null>(null);
const selectedCity = ref('');
const selectedDistrict = ref('');
const selectedDate = ref('');
const keyword = computed(() => searchQuery.value.trim());
const hasFilters = computed(() => Boolean(keyword.value || selectedCity.value || selectedDate.value));
let pendingRequest: AbortController | undefined;

const isMyMatch = (match: Match) => match.organizer_id === authStore.user?.id;

async function loadPage(cursor: string | null) {
  pendingRequest?.abort();
  const request = new AbortController();
  pendingRequest = request;
  isLoading.value = cursor === null;
  isLoadingMore.value = cursor !== null;
  loadError.value = '';

  try {
    const { data } = await ApiService.getMatches({
      limit: 24,
      exclude_unpublished_activity: true,
      q: keyword.value || undefined,
      meeting_city: selectedCity.value || undefined,
      meeting_district: selectedDistrict.value || undefined,
      date: selectedDate.value || undefined,
      cursor: cursor ?? undefined,
    }, request.signal);
    if (request.signal.aborted) return;
    matches.value = cursor ? [...matches.value, ...data.data] : data.data;
    nextCursor.value = data.next_cursor ?? null;
  } catch (error) {
    if (!request.signal.aborted) {
      loadError.value = error instanceof Error ? error.message : '載入揪團失敗';
    }
  } finally {
    if (pendingRequest === request) {
      pendingRequest = undefined;
      isLoading.value = false;
      isLoadingMore.value = false;
    }
  }
}

async function joinMatch(matchId: number) {
  if (joiningMatches.value.has(matchId)) return;
  joiningMatches.value.add(matchId);

  try {
    const response = await ApiService.joinMatch(matchId);
    const match = matches.value.find((item) => item.id === matchId);
    if (match) match.participation_status = response.data.data.status;
    toast.success('已送出申請，等待主揪審核');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      const match = matches.value.find((item) => item.id === matchId);
      if (match && error.participationStatus) match.participation_status = error.participationStatus;
      else await loadPage(null);
    }
    toast.error(error instanceof Error ? error.message : '報名揪團失敗，請重試');
  } finally {
    joiningMatches.value.delete(matchId);
  }
}

function clearFilters() {
  searchQuery.value = '';
  selectedCity.value = '';
  selectedDistrict.value = '';
  selectedDate.value = '';
  searchInput.value?.focus();
}

watch([keyword, selectedCity, selectedDistrict, selectedDate, () => authStore.user?.id], (_, previous, onCleanup) => {
  pendingRequest?.abort();
  pendingRequest = undefined;
  isLoadingMore.value = false;
  matches.value = [];
  nextCursor.value = null;
  loadError.value = '';
  isLoading.value = true;
  const timer = window.setTimeout(() => void loadPage(null), previous.length ? 250 : 0);
  onCleanup(() => window.clearTimeout(timer));
}, { immediate: true });

onBeforeUnmount(() => pendingRequest?.abort());
</script>

<style scoped>
.matches-hero {
  @apply relative isolate mb-5 flex flex-col overflow-hidden rounded-[24px] bg-[#feeed4] sm:mb-7 md:block md:min-h-[clamp(220px,24vw,280px)] lg:rounded-[32px];
}

.matches-hero-art {
  @apply pointer-events-none mt-4 w-full md:absolute md:bottom-0 md:right-0 md:mt-0 md:h-full md:w-auto;
  mask-image: linear-gradient(to right, transparent, black 18%);
}

.match-info {
  @apply mt-auto space-y-3 text-sm text-gray-600;
}
.match-info > div {
  @apply flex items-center gap-3;
}
.match-info svg {
  @apply text-primary-600;
}
</style>
