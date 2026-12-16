<template>
  <div class="min-h-screen">
    <!-- 導航列 -->
    <Navigation />

    <!-- 主要內容 -->
    <main class="max-w-4xl mx-auto py-8 px-4 sm:px-6 lg:px-8 page-enter-up">
      <!-- 載入狀態 -->
      <div v-if="isLoading" role="status" class="text-center py-16">
        <div class="spinner h-12 w-12 mx-auto"></div>
        <p class="mt-4 text-gray-600">載入中…</p>
      </div>

      <!-- 揪團詳情 -->
      <div v-else-if="match" class="space-y-6">
        <!-- 揪團基本資訊 -->
        <div class="card-elevated">
          <div class="flex justify-between items-start gap-4 mb-6">
            <h1 class="min-w-0 break-words text-2xl sm:text-3xl font-bold text-gray-900">
              {{ matchTitle }}
            </h1>
            <span
              :class="[
                'badge shrink-0',
                match.status === 'open'
                  ? (match.is_full ? 'badge-warning' : 'badge-success')
                  : match.status === 'completed'
                    ? 'badge-primary'
                    : 'badge-danger',
              ]"
            >
              {{
                match.completion?.invalid ? '無效揪團' : match.status === 'open'
                  ? (reached && approved ? '待雙方確認' : match.is_full ? '已額滿' : '進行中')
                  : match.status === 'completed'
                    ? '已完成'
                    : '已取消'
              }}
            </span>
          </div>

          <p v-if="match.activity?.description" class="text-gray-600 mb-6 text-lg leading-relaxed whitespace-pre-line">
            {{ match.activity?.description }}
          </p>

          <PromotionDeadline v-if="match.activity" :ends-at="match.activity.promotion_ends_at" :metadata="match.activity.metadata" class="mb-5" />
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
                <p class="text-sm text-gray-600">見面地區</p>
                <p class="font-semibold text-gray-900">{{ meetingRegion }}</p>
                <template v-if="canSeeMeeting && (meetingName || meetingAddress)">
                  <p v-if="meetingName" class="text-gray-900">{{ meetingName }}</p>
                  <p v-if="meetingAddress" class="text-gray-600">{{ meetingAddress }}</p>
                </template>
                <p v-else-if="!canSeeMeeting && match.status === 'open'" class="text-sm text-gray-600">報名審核通過後顯示詳細集合地點。</p>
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
                <p class="text-sm text-gray-600">見面時間（台灣時間）</p>
                <p class="font-semibold text-gray-900">{{ meetingTime }}</p>
                <p v-if="match.is_buy_one_get_one" class="text-gray-600">名額：主揪加 1 位參加者</p>
                <p v-else-if="match.activity?.target_count" class="text-gray-600">目標人數 {{ match.activity.target_count }} 人</p>
              </div>
            </div>
          </div>

          <div class="mt-6 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
            <a :href="lineShareUrl" target="_blank" rel="noopener noreferrer" class="btn-secondary px-3 text-sm sm:px-5 sm:text-base">
              分享到 LINE
            </a>
            <button type="button" class="btn-secondary px-3 text-sm sm:px-5 sm:text-base" @click="copyMatchLink">複製連結</button>
            <MatchReport v-if="authStore.isAuthenticated && match.dispute_partners?.length"
              :key="`${match.id}-${authStore.user?.id}`" :match-id="match.id" :partners="match.dispute_partners" />
          </div>
        </div>

        <div v-if="match.organizer_name" class="card">
          <h2 class="text-sm text-gray-600">主揪</h2>
          <p class="font-semibold text-gray-900">{{ match.organizer_name }}</p>
          <HostCredit class="mt-2" :credit="match.host_credit" />
          <p class="mt-2 text-xs text-gray-600">只計雙方確認的有效開團與參加者的公開評分。</p>
        </div>

        <section v-if="canSeeMeeting && match.status !== 'cancelled' && !completion?.legacy && (completion || match.status === 'open')"
          id="confirm-meeting" tabindex="-1" class="card scroll-mt-24 border-[#d2e3d1]" aria-labelledby="confirm-heading">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 id="confirm-heading" class="text-lg font-black">雙方確認見面</h2>
            <span v-if="!completion?.invalid" class="flex items-center gap-1 rounded-full bg-[#ffedce] px-3 py-1 text-sm font-bold text-[#8e400b]">
              <UiIcon name="bean" class="size-4" />{{ isOrganizer ? '主揪 +' + hostBeans : '參加 +' + guestBeans }} 顆
            </span>
          </div>
          <p v-if="completion?.invalid" class="mt-3 text-sm text-red-800">此團經查證無效，不計入主揪信用與獎勵。</p>
          <template v-else>
            <div class="my-3 grid grid-cols-2 gap-2 text-sm">
              <div v-for="step in confirmations" :key="step.name" class="rounded-xl p-3"
                :class="step.done ? 'bg-[#e4f4e4] text-[#165d41]' : 'bg-gray-50 text-gray-700'">
                <p>{{ step.name }}</p>
                <p class="mt-1 flex items-center gap-1 font-extrabold"><UiIcon :name="step.done ? 'check' : 'clock'" class="size-4"/>{{ step.label }}</p>
              </div>
            </div>
            <p class="text-sm leading-relaxed text-gray-600" aria-live="polite">{{ confirmationHint }}</p>
            <div v-if="!pairComplete" class="mt-3 flex flex-wrap items-center gap-x-4">
              <button v-if="!alreadyConfirmed" type="button" class="btn-primary text-sm" :disabled="!canComplete"
                @click="openStatusDialog('completed')">{{ isOrganizer ? '完成揪團' : '我已見面' }}</button>
              <button type="button" class="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-accent-mint"
                :disabled="!!pendingStatus" @click="loadMatchDetails(true)"><UiIcon name="refresh" class="size-4"/>更新進度</button>
            </div>
          </template>
        </section>

        <section v-if="reviewPartners.length" id="match-reviews" ref="reviewSection" class="card scroll-mt-24"
          aria-labelledby="match-reviews-title" tabindex="-1">
          <h2 id="match-reviews-title" class="text-xl font-bold text-gray-900">揪團互評</h2>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-primary-50 px-4 py-2 text-sm text-gray-700">
            <p>{{ completion?.legacy ? '歷史揪團適用原獎勵。' : '有效開團已成立。' }}雙方互評再加 {{ rewards.mutual.beans }} 顆。</p>
            <router-link to="/?farm=rewards" class="inline-flex min-h-11 items-center gap-1 font-bold text-primary-700">
              查看莊園獎勵 <UiIcon name="arrow" class="size-4" />
            </router-link>
            <router-link :to="{ path: '/', query: { farm: 'trees', friend: reviewPartners.length === 1 ? reviewPartners[0].id : undefined } }"
              class="inline-flex min-h-11 items-center gap-1 font-bold text-accent-mint">
              <UiIcon name="sprout" />雙人咖啡樹
            </router-link>
          </div>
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

        <div v-if="isOrganizer" class="card">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-xl font-bold text-gray-900">參與者管理</h2>
            <div v-if="match.status === 'open'" class="flex flex-wrap gap-2">
              <button type="button" class="btn-secondary text-red-700 hover:bg-red-50 hover:text-red-800 disabled:opacity-50"
                :disabled="!canChangeMatchStatus" @click="openStatusDialog('cancelled')">
                {{ pendingStatus === 'cancelled' ? '取消中…' : '取消揪團' }}
              </button>
            </div>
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
              class="flex flex-col gap-3 rounded-xl bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between"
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
                  <p v-if="participant.confirmed" class="text-xs font-bold text-accent-mint">已確認見面</p>
                </div>
              </div>

              <!-- 主揪可以看到狀態和操作按鈕，參與者不能 -->
              <div v-if="isOrganizer" class="flex flex-wrap items-center gap-2 sm:justify-end">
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
                  v-if="canManage && participant.status === 'pending' && !match.is_full"
                  @click="reviewParticipant(participant.id, 'approved')"
                  :disabled="!!pendingStatus || isReviewing"
                  class="min-h-11 rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-800 disabled:opacity-50"
                >
                  通過
                </button>
                <button
                  v-if="canManage && participant.status === 'pending'"
                  @click="reviewParticipant(participant.id, 'rejected')"
                  :disabled="!!pendingStatus || isReviewing"
                  class="min-h-11 rounded-xl bg-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-300 disabled:opacity-50"
                >
                  拒絕
                </button>
                <button
                  v-if="canManage && !participant.confirmed && ['pending', 'approved'].includes(participant.status)"
                  @click="reviewParticipant(participant.id, 'withdrawn')"
                  :disabled="!!pendingStatus || isReviewing"
                  class="min-h-11 rounded-xl border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  撤回報名
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 操作按鈕 -->
        <div class="flex flex-col gap-3 sm:flex-row">
          <router-link
            v-if="canJoin && !authStore.isAuthenticated"
            :to="joinLoginRoute(match.id)"
            class="flex-1 btn-accent py-4 text-center text-lg"
          >
            登入後報名
          </router-link>
          <button
            v-else-if="canJoin"
            @click="joinMatch"
            :disabled="isJoining"
            class="flex-1 btn-accent py-4 text-lg"
          >
            {{ isJoining ? '加入中...' : '報名揪團' }}
          </button>

          <p
            v-if="applicationLabel"
            class="flex-1 py-4 text-center text-lg font-semibold rounded-full bg-primary-50 text-primary-700"
            role="status"
          >
            {{ applicationLabel }}
          </p>

          <router-link to="/matches" class="flex-1 btn-secondary text-center py-4 text-lg">
            返回揪團列表
          </router-link>
        </div>
      </div>
      <div v-else-if="loadError" class="py-12 text-center" role="alert">
        <p class="mb-4 text-red-600">{{ loadError }}</p>
        <router-link to="/matches" class="btn-secondary">
          返回揪團列表
        </router-link>
      </div>
    </main>
    <dialog
      v-if="authStore.isAuthenticated && canJoin"
      ref="joinDialog"
      aria-labelledby="join-title"
      class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-slate-950/50"
    >
      <h2 id="join-title" class="text-xl font-bold">確認報名</h2>
      <p class="mt-4 font-semibold">{{ matchTitle }}</p>
      <p>{{ meetingTime }}（台灣時間）</p>
      <p>{{ meetingRegion }}</p>
      <p class="mt-3 text-sm text-gray-600">送出後需等待主揪審核，通過後即可查看詳細見面地點。</p>
      <div class="mt-6 flex justify-end gap-3">
        <button type="button" class="btn-secondary" autofocus @click="joinDialog?.close()">先不要</button>
        <button type="button" class="btn-primary" :disabled="!canJoin || isJoining" @click="joinDialog?.close(); joinMatch()">確認報名</button>
      </div>
    </dialog>
    <dialog
      ref="statusDialog"
      aria-labelledby="match-status-title"
      aria-describedby="match-status-description"
      class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-slate-950/50"
    >
      <h2 id="match-status-title" class="text-xl font-bold">{{ statusAction === 'completed' ? '完成揪團？' : '取消揪團？' }}</h2>
      <p id="match-status-description" class="mt-3 text-sm leading-relaxed text-gray-600">
        {{ statusAction === 'completed'
          ? (isOrganizer ? '請先核對出席名單，未到者請先撤回。確認後無法變更名單，至少一位核准夥伴也確認才算有效開團。' : '請只在確實與主揪見面後確認。送出後無法撤回，雙方確認後才能互評及領取獎勵。')
          : '取消後會停止接受報名，原連結和報名紀錄會保留。' }}
      </p>
      <form method="dialog" class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="submit" class="btn-secondary" autofocus>保留揪團</button>
        <button type="button" :class="statusAction === 'completed' ? 'btn-primary' : 'btn-danger'" @click="changeMatchStatus">
          {{ statusAction === 'completed' ? '確認完成揪團' : '確認取消揪團' }}
        </button>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { useNow, useIntervalFn } from '@vueuse/core';
import HostCredit from '@/components/HostCredit.vue';
import type { Completion } from '../../../shared/hostCredit';
import { participationLabel } from '@/lib/participation';
import { formatMeetingRegion, type ReviewPartner } from '@/lib/matches';
import { useRoute, useRouter } from 'vue-router';
import { joinLoginRoute } from '@/lib/loginRedirect';
import { useAuthStore } from '@/stores/auth';
import ApiService, { ApiError } from '@/services/api';
import { useToast } from 'vue-toastification';
import Navigation from '@/components/Navigation.vue';
import PromotionDeadline from '@/components/PromotionDeadline.vue';
import MatchReviewForm from '@/components/MatchReviewForm.vue';
import UiIcon from '@/components/UiIcon.vue';
import { rewards, hostBeans, guestBeans } from '../../../shared/farmCollection';
import MatchReport from '@/components/MatchReport.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const toast = useToast();

const match = ref<any>(null);
const participants = ref<any[]>([]);
const isLoading = ref(false);
const loadError = ref('');
let pendingLoad: AbortController | undefined;
const isJoining = ref(false);
const joinDialog = ref<HTMLDialogElement | null>(null);
type MatchStatusAction = 'completed' | 'cancelled';
const pendingStatus = ref<MatchStatusAction | null>(null);
const statusAction = ref<MatchStatusAction>('completed');
const isReviewing = ref(false);
const statusDialog = ref<HTMLDialogElement | null>(null);
const reviewSection = ref<HTMLElement | null>(null);
const reviewPartners = computed<ReviewPartner[]>(() => match.value?.review_partners ?? []);

// 計算是否為主揪
const isOrganizer = computed(() => {
  return !!authStore.user && match.value?.organizer_id === authStore.user.id;
});

const canJoin = computed(() => !!match.value && !isOrganizer.value &&
  match.value.status === 'open' && !match.value.is_full && !match.value.participation_status &&
  !reached.value);
const canChangeMatchStatus = computed(() => isOrganizer.value && match.value?.status === 'open' &&
  !pendingStatus.value && !isReviewing.value);

const canSeeMeeting = computed(() => authStore.isAuthenticated &&
  (isOrganizer.value || match.value?.participation_status === 'approved'));
const now = useNow({ interval: 1000 });
const completion = computed<Completion | undefined>(() => match.value?.completion);
const approved = computed(() => completion.value?.approved ?? participants.value.filter(p => p.status === 'approved').length);
const canManage = computed(() => match.value?.status === 'open' && !completion.value?.host && !completion.value?.invalid);
const reached = computed(() => Date.parse(match.value?.match_time) <= now.value.getTime());
const alreadyConfirmed = computed(() => isOrganizer.value ? completion.value?.host : completion.value?.guest);
const pairComplete = computed(() => match.value?.status === 'completed' && (isOrganizer.value || completion.value?.guest));
const canComplete = computed(() => canSeeMeeting.value && reached.value && !pendingStatus.value && !isReviewing.value &&
  !completion.value?.invalid && !completion.value?.legacy && !alreadyConfirmed.value && approved.value > 0 &&
  (match.value?.status === 'open' || (!isOrganizer.value && match.value?.status === 'completed')));
const confirmations = computed(() => {
  const c = completion.value;
  const done = isOrganizer.value ? !!c?.confirmed : !!c?.guest;
  return [
    { name: isOrganizer.value ? '你（主揪）' : '主揪', done: !!c?.host, label: c?.host ? '已確認' : '待確認' },
    { name: isOrganizer.value ? '核准夥伴' : '你（參加者）', done, label: isOrganizer.value
      ? (c?.confirmed ?? 0) + ' / ' + approved.value + ' 已確認' : done ? '已確認' : '待確認' },
  ];
});
const confirmationHint = computed(() => {
  if (pairComplete.value) return '已完成雙方確認，可前往莊園領獎。每團主揪獎勵只發一次。';
  if (!approved.value) return '至少核准一位夥伴，見面後才能確認。';
  if (!reached.value) return '約定時間到後開放確認，雙方實際見面後再送出。';
  if (alreadyConfirmed.value) return isOrganizer.value ? '等待核准夥伴確認見面。' : '等待主揪確認見面。';
  return '已經見面了嗎？雙方都確認後才能互評、領取咖啡豆。';
});
const matchTitle = computed(() => match.value?.activity_title || match.value?.activity?.title || '未知活動');
const meetingRegion = computed(() => formatMeetingRegion(match.value?.meeting_city, match.value?.meeting_district));
const meetingName = computed(() => match.value?.meeting_name || match.value?.activity?.location?.name);
const meetingAddress = computed(() => match.value?.meeting_address || match.value?.activity?.location?.address);
const taipeiDateTime = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: 'long', day: 'numeric',
  weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const meetingTime = computed(() => {
  const timestamp = Date.parse(match.value?.match_time);
  return Number.isFinite(timestamp) ? taipeiDateTime.format(timestamp) : '時間未設定';
});
const matchRoute = computed(() => match.value
  ? router.resolve({ name: 'MatchDetails', params: { id: match.value.id } })
  : null);
const matchUrl = computed(() => matchRoute.value
  ? new URL(matchRoute.value.href, window.location.origin).href
  : '');
const lineShareUrl = computed(() => {
  const url = new URL('https://social-plugins.line.me/lineit/share');
  url.searchParams.set('url', matchUrl.value);
  url.searchParams.set('text', [matchTitle.value, `${meetingTime.value}（台灣時間）`, meetingRegion.value].join('\n'));
  return url.href;
});

async function copyMatchLink() {
  try {
    await navigator.clipboard.writeText(matchUrl.value);
    toast.success('已複製揪團連結');
  } catch {
    toast.error('無法複製連結，可從網址列複製');
  }
}

const applicationLabel = computed(() =>
  participationLabel(match.value?.participation_status, match.value?.status)
);

// 處理圖片載入錯誤
const handleImageError = (event: Event) => {
  const target = event.target as HTMLImageElement;
  target.src = '/default-avatar.svg';
};

// 載入揪團詳情
async function loadMatchDetails(inBackground = false, focusReviews = false) {
  const matchId = Number(route.params.id);
  if (!route.params.id) return;
  if (inBackground && pendingLoad && !pendingLoad.signal.aborted) return;
  pendingLoad?.abort();
  const request = new AbortController();
  pendingLoad = request;
  if (!inBackground) {
    isLoading.value = true;
    loadError.value = '';
    match.value = null;
    participants.value = [];
  }

  try {
    if (!Number.isSafeInteger(matchId) || matchId < 1) throw new Error('無效的揪團 ID');

    const { data } = await ApiService.getMatchDetails(matchId, request.signal);
    if (request.signal.aborted) return;
    match.value = data.data;

    if (isOrganizer.value) {
      const { data: roster } = await ApiService.getMatchParticipants(matchId, request.signal);
      if (!request.signal.aborted) participants.value = roster.data;
    }
  } catch (error) {
    if (request.signal.aborted) return;
    if (inBackground) {
      if (focusReviews && match.value?.status === 'completed') toast.error('暫時無法載入互評，請重新整理');
      return;
    }
    loadError.value = error instanceof Error ? error.message : '載入揪團詳情失敗';
    if (match.value) toast.error(loadError.value);
  } finally {
    if (pendingLoad === request) {
      pendingLoad = undefined;
      isLoading.value = false;
      if (focusReviews && !request.signal.aborted) {
        await nextTick();
        if (match.value?.id === matchId) reviewSection.value?.focus();
      } else if (!inBackground && route.hash === '#confirm-meeting' && !request.signal.aborted) {
        await nextTick();
        if (match.value?.id === matchId) {
          const section = document.getElementById('confirm-meeting');
          section?.focus({ preventScroll: true });
          section?.scrollIntoView({ block: 'start' });
        }
      }
    }
  }
}

function refreshOnReturn() {
  if (document.visibilityState !== 'visible' ||
      isLoading.value || isJoining.value || isReviewing.value || pendingStatus.value) return;
  void loadMatchDetails(Boolean(match.value));
}

const joinMatch = async () => {
  if (isJoining.value || !canJoin.value || !authStore.isAuthenticated) return;
  pendingLoad?.abort();
  isJoining.value = true;
  const currentMatch = match.value;

  try {
    const response = await ApiService.joinMatch(currentMatch.id);
    currentMatch.participation_status = response.data.data.status;
    toast.success('已送出申請，等待主揪審核');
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

function openStatusDialog(status: MatchStatusAction) {
  if (!(status === 'completed' ? canComplete.value : canChangeMatchStatus.value) || statusDialog.value?.open) return;
  statusAction.value = status;
  statusDialog.value?.showModal();
}

async function changeMatchStatus() {
  if (!statusDialog.value?.open) return;
  statusDialog.value.close();
  if (!(statusAction.value === 'completed' ? canComplete.value : canChangeMatchStatus.value)) return;
  pendingLoad?.abort();
  const matchId = match.value.id;
  const status = statusAction.value;
  const completing = status === 'completed';
  pendingStatus.value = status;
  try {
    const response = completing
      ? await (isOrganizer.value ? ApiService.completeMatch(matchId) : ApiService.confirmMatch(matchId))
      : await ApiService.cancelMatch(matchId);
    if (match.value?.id === matchId) {
      match.value.status = completing ? response.data.data.status : 'cancelled';
      if (completing) await loadMatchDetails(true, match.value.status === 'completed');
    }
    toast.success(completing ? response.data.data.status === 'completed' ? '雙方確認完成' : '已確認，等待對方' : '已取消揪團');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && match.value?.id === matchId) {
      await loadMatchDetails(true);
    }
    toast.error(error instanceof Error ? error.message : '無法更新揪團狀態，請重試');
  } finally {
    pendingStatus.value = null;
  }
}

const reviewParticipant = async (participantId: number, status: 'approved' | 'rejected' | 'withdrawn') => {
  if (!canChangeMatchStatus.value) return;
  if (status === 'withdrawn' && !window.confirm('確定撤回這筆報名？報名紀錄會保留。')) return;
  pendingLoad?.abort();
  isReviewing.value = true;
  const matchId = match.value.id;

  try {
    const response = await ApiService.updateParticipantStatus(matchId, participantId, status);
    if (match.value?.id === matchId) {
      const participant = participants.value.find((item) => item.id === participantId);
      if (participant) participant.status = response.data.data.status;
      if (status === 'approved' && match.value.is_buy_one_get_one) match.value.is_full = true;
      if (status === 'withdrawn' || status === 'approved') await loadMatchDetails(true);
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

watch([() => route.params.id, () => authStore.user?.id], () => {
  joinDialog.value?.close();
  if (statusDialog.value?.open) statusDialog.value.close();
  void loadMatchDetails(false, route.hash === '#match-reviews');
}, { immediate: true });

watch([match, () => route.query.join, canJoin], ([current, intent, eligible]) => {
  if (!eligible) joinDialog.value?.close();
  if (!current || intent !== '1' || !authStore.isAuthenticated || current.id !== Number(route.params.id)) return;
  void router.replace({ query: { ...route.query, join: undefined }, hash: route.hash });
  if (eligible) joinDialog.value?.showModal();
  else if (!current.participation_status) toast.info(isOrganizer.value ? '這是你發起的揪團' : '此揪團目前無法報名');
}, { flush: 'post' });

async function refreshReviews() {
  pendingLoad?.abort();
  await loadMatchDetails(true);
}

useIntervalFn(() => {
  if (reached.value && canSeeMeeting.value && match.value?.status === 'open' && !completion.value?.invalid &&
      !statusDialog.value?.open) refreshOnReturn();
}, 20000);

onMounted(() => {
  document.addEventListener('visibilitychange', refreshOnReturn);
  window.addEventListener('focus', refreshOnReturn);
  window.addEventListener('pageshow', refreshOnReturn);
});
onUnmounted(() => {
  pendingLoad?.abort();
  document.removeEventListener('visibilitychange', refreshOnReturn);
  window.removeEventListener('focus', refreshOnReturn);
  window.removeEventListener('pageshow', refreshOnReturn);
});
</script>
