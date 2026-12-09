<template>
  <div class="min-h-screen">
    <!-- 導航列 -->
    <Navigation />

    <!-- 主要內容 -->
    <main class="max-w-4xl mx-auto py-8 px-4 sm:px-6 lg:px-8 page-enter-up">
      <!-- 載入狀態 -->
      <div v-if="isLoading" class="text-center py-16">
        <div class="spinner h-12 w-12 mx-auto"></div>
        <p class="text-gray-400 mt-4">載入中...</p>
      </div>

      <!-- 配對詳情 -->
      <div v-else-if="match" class="space-y-6">
        <!-- 配對基本資訊 -->
        <div class="card-elevated">
          <div class="flex justify-between items-start mb-6">
            <h1 class="text-3xl font-bold text-gray-900">
              {{ match.activity_title || match.activity?.title || '未知活動' }}
            </h1>
            <span
              :class="[
                'badge',
                match.status === 'open'
                  ? (match.is_full ? 'badge-warning' : 'badge-success')
                  : match.status === 'completed'
                    ? 'badge-primary'
                    : 'badge-danger',
              ]"
            >
              {{
                match.status === 'open'
                  ? (match.is_full ? '已額滿' : '進行中')
                  : match.status === 'completed'
                    ? '已完成'
                    : '已取消'
              }}
            </span>
          </div>

          <p class="text-gray-500 mb-6 text-lg leading-relaxed">
            {{ match.activity?.description }}
          </p>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div class="flex items-start">
              <div
                class="w-12 h-12 rounded-xl bg-primary-50 flex items-center justify-center mr-4 flex-shrink-0"
              >
                <svg
                  class="w-6 h-6 text-primary-500"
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
              <div>
                <p class="text-sm text-gray-600">{{ formatMeetingRegion(match.meeting_city, match.meeting_district) }}</p>
                <p class="font-semibold text-gray-900">{{ match.meeting_name || match.activity?.location?.name }}</p>
                <p class="text-gray-500">{{ match.meeting_address || match.activity?.location?.address }}</p>
              </div>
            </div>

            <div class="flex items-start">
              <div
                class="w-12 h-12 rounded-xl bg-accent-coral/10 flex items-center justify-center mr-4 flex-shrink-0"
              >
                <svg
                  class="w-6 h-6 text-accent-coral"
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
              <div>
                <p class="font-semibold text-gray-900">{{ formatDate(match.match_time) }}</p>
                <p v-if="match.is_buy_one_get_one" class="text-gray-600">名額：主揪加 1 位參加者</p>
                <p v-else class="text-gray-500">目標人數: {{ match.activity?.target_count }} 人</p>
              </div>
            </div>
          </div>
        </div>

        <!-- 開局者資訊 -->
        <div class="card">
          <h2 class="text-xl font-bold text-gray-900 mb-4">開局者資訊</h2>
          <div class="flex items-center space-x-4">
            <div class="relative">
              <img
                :src="match.organizer?.avatar_url || '/default-avatar.svg'"
                @error="handleImageError"
                :alt="match.organizer?.name"
                class="h-16 w-16 rounded-2xl object-cover ring-4 ring-primary-50"
              />
              <div
                class="absolute -bottom-1 -right-1 w-5 h-5 bg-green-500 rounded-full border-2 border-white"
              ></div>
            </div>
            <div>
              <p class="font-bold text-lg text-gray-900">{{ match.organizer?.name }}</p>
              <p class="text-gray-500">{{ match.organizer?.email }}</p>
            </div>
          </div>
        </div>

        <MatchReport v-if="authStore.isAuthenticated && match.dispute_partners?.length"
          :key="`${match.id}-${authStore.user?.id}`" :match-id="match.id" :partners="match.dispute_partners" />

        <section v-if="reviewPartners.length" id="match-reviews" ref="reviewSection" class="card scroll-mt-6"
          aria-labelledby="match-reviews-title" tabindex="-1">
          <h2 id="match-reviews-title" class="text-xl font-bold text-gray-900">揪團互評</h2>
          <div class="mt-4 space-y-3">
            <MatchReviewForm
              v-for="partner in reviewPartners"
              :key="`${match.id}-${authStore.user?.id}-${partner.id}`"
              :match-id="match.id"
              :partner="partner"
              @refresh="refreshReviews"
            />
          </div>
        </section>

        <!-- 參與者列表 (如果是開局者或參與者) -->
        <div v-if="isOrganizer" class="card">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-xl font-bold text-gray-900">參與者管理</h2>
            <button v-if="match.status === 'open'" type="button" class="btn-primary disabled:opacity-50"
              :disabled="!canComplete" @click="completeDialog?.showModal()">
              {{ isCompleting ? '處理中…' : '完成揪團' }}
            </button>
          </div>
          <div v-if="participants.length === 0" class="text-center py-12">
            <div
              class="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4"
            >
              <svg
                class="w-8 h-8 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
                />
              </svg>
            </div>
            <p class="text-gray-500">還沒有人申請參與</p>
          </div>
          <div v-else class="space-y-3">
            <div
              v-for="participant in participants"
              :key="participant.id"
              class="flex items-center justify-between p-4 bg-gray-50 rounded-xl hover:bg-white hover:shadow-md transition-all duration-200"
            >
              <div class="flex items-center space-x-4">
                <img
                  :src="participant.user?.avatar_url || '/default-avatar.svg'"
                  @error="handleImageError"
                  :alt="participant.user?.name"
                  class="h-12 w-12 rounded-xl object-cover"
                />
                <div>
                  <p class="font-semibold text-gray-900">{{ participant.user?.name }}</p>
                </div>
              </div>

              <!-- 開局者可以看到狀態和操作按鈕，參與者不能 -->
              <div v-if="isOrganizer" class="flex items-center space-x-2">
                <span
                  :class="[
                    'badge',
                    participant.status === 'pending'
                      ? 'badge-warning'
                      : participant.status === 'approved'
                        ? 'badge-success'
                        : participant.status === 'rejected' ? 'badge-danger' : 'bg-gray-100 text-gray-700',
                  ]"
                >
                  {{ participationLabel(participant.status, match.status) }}
                </span>

                <button
                  v-if="match.status === 'open' && participant.status === 'pending' && !match.is_full"
                  @click="reviewParticipant(participant.id, 'approved')"
                  :disabled="isCompleting || isReviewing"
                  class="px-4 py-2 bg-green-500 hover:bg-green-600 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  通過
                </button>
                <button
                  v-if="match.status === 'open' && participant.status === 'pending'"
                  @click="reviewParticipant(participant.id, 'rejected')"
                  :disabled="isCompleting || isReviewing"
                  class="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
                >
                  拒絕
                </button>
                <button
                  v-if="match.status === 'open' && ['pending', 'approved'].includes(participant.status)"
                  @click="reviewParticipant(participant.id, 'withdrawn')"
                  :disabled="isCompleting || isReviewing"
                  class="rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  撤回報名
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 操作按鈕 -->
        <div class="flex space-x-4">
          <button
            v-if="canJoin"
            @click="joinMatch"
            :disabled="isJoining"
            class="flex-1 btn-accent py-4 text-lg"
          >
            {{ isJoining ? '加入中...' : '參與配對' }}
          </button>

          <p
            v-if="applicationLabel"
            class="flex-1 py-4 text-center text-lg font-semibold rounded-full bg-primary-50 text-primary-700"
            role="status"
          >
            {{ applicationLabel }}
          </p>

          <router-link to="/matches" class="flex-1 btn-secondary text-center py-4 text-lg">
            返回配對列表
          </router-link>
        </div>
      </div>
      <div v-else-if="loadError" class="py-12 text-center" role="alert">
        <p class="mb-4 text-red-600">{{ loadError }}</p>
        <router-link to="/matches" class="btn-secondary">返回配對列表</router-link>
      </div>
    </main>
    <dialog ref="completeDialog" aria-labelledby="match-status-title" aria-describedby="match-status-description"
      class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-slate-950/50">
      <h2 id="match-status-title" class="text-xl font-bold">完成揪團？</h2>
      <p id="match-status-description" class="mt-3 text-sm leading-relaxed text-gray-600">
        請在見面結束後確認。若有人未出席，請先撤回該筆報名。完成後會停止接受報名，主揪與已核准的參加者就能互評。
      </p>
      <form method="dialog" class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="submit" class="btn-secondary" autofocus>保留揪團</button>
        <button type="button" class="btn-primary" @click="completeMatch">確認完成揪團</button>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { participationLabel } from '@/lib/participation';
import { formatMeetingRegion, type ReviewPartner } from '@/lib/matches';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import ApiService, { ApiError } from '@/services/api';
import { useToast } from 'vue-toastification';
import { format } from 'date-fns';
import { zhTW } from 'date-fns/locale';
import Navigation from '@/components/Navigation.vue';
import MatchReviewForm from '@/components/MatchReviewForm.vue';
import MatchReport from '@/components/MatchReport.vue';

const route = useRoute();
const authStore = useAuthStore();
const toast = useToast();

const match = ref<any>(null);
const participants = ref<any[]>([]);
const isLoading = ref(false);
const loadError = ref('');
let currentLoad = 0;
const isJoining = ref(false);
const isReviewing = ref(false);
const isCompleting = ref(false);
const completeDialog = ref<HTMLDialogElement | null>(null);
const reviewSection = ref<HTMLElement | null>(null);
const reviewPartners = computed<ReviewPartner[]>(() => match.value?.review_partners ?? []);

// 計算是否為開局者
const isOrganizer = computed(() => {
  return !!authStore.user && match.value?.organizer_id === authStore.user.id;
});

const canJoin = computed(() => !!match.value && !isOrganizer.value &&
  match.value.status === 'open' && !match.value.is_full && !match.value.participation_status &&
  Date.parse(match.value.match_time) > Date.now());

const canComplete = computed(() => isOrganizer.value && match.value?.status === 'open' &&
  !isCompleting.value && !isReviewing.value);

const applicationLabel = computed(() =>
  participationLabel(match.value?.participation_status, match.value?.status)
);

// 格式化日期
const formatDate = (date: string | number) => {
  if (!date) return '未設定';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '未設定';
  return format(d, 'MM月dd日 HH:mm', { locale: zhTW });
};

// 處理圖片載入錯誤
const handleImageError = (event: Event) => {
  const target = event.target as HTMLImageElement;
  target.src = '/default-avatar.svg';
};

// 載入配對詳情
async function loadMatchDetails(inBackground = false, focusReviews = false) {
  const matchId = Number(route.params.id);
  if (!route.params.id) return;
  const request = ++currentLoad;
  if (!inBackground) {
    isLoading.value = true;
    loadError.value = '';
    match.value = null;
    participants.value = [];
  }

  try {
    if (!Number.isSafeInteger(matchId) || matchId < 1) throw new Error('無效的配對 ID');

    const { data } = await ApiService.getMatchDetails(matchId);
    if (request !== currentLoad) return;
    match.value = data.data;

    if (isOrganizer.value) {
      const { data: roster } = await ApiService.getMatchParticipants(matchId);
      if (request === currentLoad) participants.value = roster.data;
    }
  } catch (error) {
    if (request !== currentLoad) return;
    if (inBackground) {
      if (focusReviews) toast.error('暫時無法載入互評，請重新整理');
      return;
    }
    loadError.value = error instanceof Error ? error.message : '載入配對詳情失敗';
    if (match.value) toast.error(loadError.value);
  } finally {
    if (request === currentLoad) {
      isLoading.value = false;
      if (focusReviews) {
        await nextTick();
        if (request === currentLoad) reviewSection.value?.focus();
      }
    }
  }
}

const joinMatch = async () => {
  if (isJoining.value || !canJoin.value) return;
  isJoining.value = true;
  const currentMatch = match.value;

  try {
    const response = await ApiService.joinMatch(currentMatch.id);
    currentMatch.participation_status = response.data.data.status;
    toast.success('已送出申請，等待主辦人審核');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      if (error.participationStatus) currentMatch.participation_status = error.participationStatus;
      else if (match.value?.id === currentMatch.id) await loadMatchDetails(true);
    }
    toast.error(error instanceof Error ? error.message : '無法送出申請');
  } finally {
    isJoining.value = false;
  }
};

const reviewParticipant = async (participantId: number, status: 'approved' | 'rejected' | 'withdrawn') => {
  if (!canComplete.value) return;
  if (status === 'withdrawn' && !window.confirm('確定撤回這筆報名？報名紀錄會保留。')) return;
  currentLoad++;
  isReviewing.value = true;
  const matchId = match.value.id;

  try {
    const response = await ApiService.updateParticipantStatus(matchId, participantId, status);
    if (match.value?.id === matchId) {
      const participant = participants.value.find((item) => item.id === participantId);
      if (participant) participant.status = response.data.data.status;
      if (status === 'approved' && match.value.is_buy_one_get_one) match.value.is_full = true;
      if (status === 'withdrawn') await loadMatchDetails(true);
    }
    toast.success(participationLabel(response.data.data.status));
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && match.value?.id === matchId) {
      await loadMatchDetails(true);
    }
    toast.error(error instanceof Error ? error.message : '無法審核申請');
  } finally {
    isReviewing.value = false;
  }
};

async function completeMatch() {
  if (!completeDialog.value?.open) return;
  completeDialog.value.close();
  if (!canComplete.value) return;
  const matchId = match.value.id;
  isCompleting.value = true;
  currentLoad++;
  try {
    await ApiService.completeMatch(matchId);
    if (match.value?.id === matchId) {
      match.value.status = 'completed';
      await loadMatchDetails(true, true);
    }
    toast.success('揪團已完成');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && match.value?.id === matchId) {
      await loadMatchDetails(true);
    }
    toast.error(error instanceof Error ? error.message : '無法完成揪團，請重試');
  } finally {
    isCompleting.value = false;
  }
}

async function refreshReviews() {
  await loadMatchDetails(true);
}

function refreshOnReturn() {
  if (document.visibilityState !== 'visible' || isLoading.value || isCompleting.value ||
      isJoining.value || isReviewing.value) return;
  if (isOrganizer.value || match.value?.participation_status === 'approved') void refreshReviews();
}

watch(() => [route.params.id, authStore.user?.id], () => {
  if (completeDialog.value?.open) completeDialog.value.close();
  void loadMatchDetails(false, route.hash === '#match-reviews');
}, { immediate: true });

onMounted(() => {
  document.addEventListener('visibilitychange', refreshOnReturn);
  window.addEventListener('focus', refreshOnReturn);
});
onUnmounted(() => {
  currentLoad++;
  document.removeEventListener('visibilitychange', refreshOnReturn);
  window.removeEventListener('focus', refreshOnReturn);
});
</script>
