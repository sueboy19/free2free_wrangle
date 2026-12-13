<template>
  <div class="min-h-screen">
    <!-- 導航列 -->
    <Navigation />

    <!-- 主要內容 -->
    <main class="max-w-7xl mx-auto px-4 py-5 sm:px-6 sm:py-8 lg:px-8 page-enter-up">
      <!-- 頁面標題 -->
      <div class="mb-5 sm:mb-7">
        <h1 class="text-3xl font-bold text-gray-900 mb-2">揪團列表</h1>
      </div>

      <!-- 搜尋和篩選 -->
      <section aria-label="揪團篩選"
        class="mb-5 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
        <div class="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <div class="col-span-2 min-w-0 md:col-span-1">
            <label for="match-search" class="label">搜尋</label>
            <div class="relative">
              <input
                id="match-search"
                ref="searchInput"
                v-model="searchQuery"
                maxlength="120"
                type="text"
                class="input pl-10"
                placeholder="搜尋活動標題或描述"
              />
              <svg
                class="w-5 h-5 text-gray-400 absolute left-3 top-3.5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </div>
          </div>
          <MeetingRegionFields v-model:city="selectedCity" v-model:district="selectedDistrict" />
          <div class="col-span-2 min-w-0 md:col-span-1">
            <label for="match-date" class="label">日期（台灣時間）</label>
            <input id="match-date" v-model="selectedDate" type="date" class="input h-12 min-w-0 px-2 sm:px-4" />
          </div>
        </div>
        <div class="mt-3 flex min-h-11 items-center justify-between gap-3">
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
        <p class="text-gray-400 mt-4">載入揪團中...</p>
      </div>

      <!-- 揪團列表 -->
      <div v-else-if="!loadError && matches.length === 0" class="py-10 text-center sm:py-14">
        <div
          class="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-gray-100"
        >
          <svg
            class="h-6 w-6 text-gray-500"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        <p class="mb-4 text-lg text-gray-600" role="status">{{ hasFilters ? '沒有符合條件的揪團' : '暫無可用的揪團' }}</p>
        <button v-if="hasFilters" type="button" class="btn-secondary" @click="clearFilters">查看全部揪團</button>
        <router-link v-else to="/matches/create" class="btn-primary inline-flex items-center">
          <svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 4v16m8-8H4"
            />
          </svg>
          發起第一個揪團
        </router-link>
      </div>

      <div v-else-if="matches.length" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div
          v-for="(match, index) in matches"
          :key="match.id"
          :class="[
            'card group hover:-translate-y-1',
            isMyMatch(match)
              ? 'ring-2 ring-primary-200 bg-gradient-to-br from-primary-50/50 to-white'
              : '',
          ]"
          :style="{ animationDelay: `${index * 50}ms` }"
        >
          <!-- 自己的揪團標記 -->
          <div v-if="isMyMatch(match)" class="flex items-center justify-between mb-3">
            <span class="badge badge-primary">
              <svg class="mr-1.5 w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fill-rule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clip-rule="evenodd"
                />
              </svg>
              你的揪團
            </span>
          </div>

          <!-- 活動資訊 -->
          <div class="mb-4">
            <h3
              class="text-xl font-bold text-gray-900 mb-2 group-hover:text-primary-600 transition-colors"
            >
              {{ match.activity?.title || '未知活動' }}
            </h3>
            <p class="text-gray-500 text-sm mb-4 line-clamp-2">
              {{ match.activity?.description }}
            </p>

            <!-- 資訊列表 -->
            <div class="space-y-2">
              <div class="flex items-center text-sm text-gray-500">
                <div class="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center mr-3">
                  <svg
                    class="w-4 h-4 text-primary-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                    />
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                </div>
                <div class="min-w-0">
                  <div>{{ formatMeetingRegion(match.meeting_city, match.meeting_district) }}</div>
                  <div v-if="!match.activity?.store_brand && match.activity?.location?.name" class="truncate text-xs">{{ match.activity.location.name }}</div>
                </div>
              </div>

              <div class="flex items-center text-sm text-gray-500">
                <div
                  class="w-8 h-8 rounded-lg bg-accent-coral/10 flex items-center justify-center mr-3"
                >
                  <svg
                    class="w-4 h-4 text-accent-coral"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                </div>
                <span>{{ formatDate(match.match_time) }}</span>
              </div>

              <div class="flex items-center text-sm text-gray-500">
                <div
                  class="w-8 h-8 rounded-lg bg-accent-mint/10 flex items-center justify-center mr-3"
                >
                  <svg
                    class="w-4 h-4 text-accent-mint"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                </div>
                <span>主揪: {{ match.organizer?.name || '未知' }}</span>
              </div>
            </div>
          </div>

          <!-- 操作按鈕 -->
          <div class="flex space-x-3 pt-4 border-t border-gray-100" v-if="match.id">
            <router-link
              :to="`/matches/${match.id}`"
              class="flex-1 py-2.5 text-center text-sm font-semibold rounded-xl transition-colors"
              :class="
                isMyMatch(match)
                  ? 'bg-primary-100 text-primary-700 hover:bg-primary-200'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              "
            >
              查看詳情
            </router-link>
            <router-link
              v-if="!authStore.isAuthenticated && !match.is_full"
              :to="joinLoginRoute(match.id)"
              class="btn-primary flex-1 text-center text-sm"
            >登入後報名</router-link>
            <button
              v-else-if="!isMyMatch(match) && !match.participation_status && !match.is_full"
              @click="joinMatch(match.id)"
              :disabled="joiningMatches.has(match.id)"
              class="flex-1 bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white font-semibold py-2.5 rounded-xl text-sm transition-all duration-200 shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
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
        </div>
      </div>
      <div v-if="loadError" class="mt-8 text-center" role="alert">
        <p class="text-red-600">{{ loadError }}</p>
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
import { formatMeetingRegion, type Match } from '@/lib/matches';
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

const matchDateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const formatDate = (date: string) => Number.isFinite(Date.parse(date))
  ? matchDateFormat.format(new Date(date)) : '未設定';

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
