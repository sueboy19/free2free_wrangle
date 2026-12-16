<template>
  <div>
    <Navigation />
    <main class="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <h1 class="text-2xl font-black sm:text-3xl">個人資料</h1>

      <section class="card-elevated" aria-labelledby="user-name">
        <div class="flex items-center gap-4 sm:gap-6">
          <img :src="user?.avatar_url || '/default-avatar.svg'" @error="handleImageError"
            alt="" class="size-16 shrink-0 rounded-full object-cover ring-4 ring-primary-100 sm:size-24" />
          <div class="min-w-0">
            <h2 id="user-name" class="mb-1 text-xl font-extrabold sm:text-2xl">{{ user?.name }}</h2>
            <p class="mb-2 text-sm text-gray-600 sm:text-base">{{ user?.email }}</p>
            <div class="flex flex-wrap gap-2">
              <span class="badge bg-gray-100 text-gray-700">{{ provider }}</span>
              <span v-if="authStore.isAdmin" class="badge-primary">管理員</span>
            </div>
          </div>
        </div>
        <dl class="mt-6 grid grid-cols-3 divide-x divide-gray-200 border-t border-gray-200 pt-5 text-center">
          <div v-for="stat in stats" :key="stat.label" class="flex flex-col-reverse gap-1">
            <dt class="text-xs font-medium text-gray-600 sm:text-base">{{ stat.label }}</dt>
            <dd class="text-2xl font-black text-primary-700 sm:text-3xl">{{ loading || error ? '—' : stat.count }}</dd>
          </div>
        </dl>
      </section>

      <section class="card flex flex-wrap items-center justify-between gap-4" aria-labelledby="session-title">
        <div>
          <h2 id="session-title" class="text-lg font-extrabold">登入安全</h2>
          <p class="mt-1 text-sm text-gray-600">登出後，這台裝置和其他裝置都需要重新登入。</p>
        </div>
        <button class="btn-secondary text-red-700" :disabled="revoking" @click="revokeAll">
          {{ revoking ? '撤銷中…' : '登出所有裝置' }}
        </button>
        <p v-if="revokeError" role="alert" class="text-sm text-red-700">{{ revokeError }}</p>
      </section>

      <section class="card-elevated" aria-labelledby="recent-title">
        <div class="mb-4 flex items-center justify-between">
          <h2 id="recent-title" class="text-xl font-extrabold">最近活動</h2>
          <router-link to="/my-matches" class="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-primary-700">
            查看全部 <UiIcon name="arrow" class="size-4" />
          </router-link>
        </div>
        <div v-if="loading" class="py-8 text-center" role="status">載入中…</div>
        <div v-else-if="error" class="py-4 text-center" role="alert">
          <p class="mb-3">{{ error }}</p>
          <button class="btn-secondary" @click="loadActivities">重試</button>
        </div>
        <div v-else-if="!matches.length" class="pb-6 text-center text-gray-600">
          <CoffeeCup class="mx-auto mb-4 w-24" />
          <p>暫無活動記錄</p>
        </div>
        <ul v-else class="divide-y divide-gray-100">
          <li v-for="match in matches.slice(0, 5)" :key="match.id">
            <router-link :to="`/matches/${match.id}`"
              class="flex items-center gap-3 rounded-xl py-4 hover:bg-gray-50 sm:px-3">
              <span class="hidden size-11 shrink-0 place-items-center rounded-xl bg-primary-50 text-primary-600 sm:grid">
                <UiIcon :name="hosted(match) ? 'plus' : 'users'" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="font-bold">{{ match.activity?.title }}</p>
                <p class="mt-1 text-sm text-gray-600">
                  {{ hosted(match) ? '主揪' : '報名' }} · {{ formatMatchTime(match.match_time) }}
                </p>
              </div>
              <span class="badge shrink-0 bg-gray-100">{{ activityStatus(match) }}</span>
            </router-link>
          </li>
        </ul>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import Navigation from '@/components/Navigation.vue';
import UiIcon from '@/components/UiIcon.vue';
import CoffeeCup from '@/components/CoffeeCup.vue';
import { useAuthStore } from '@/stores/auth';
import { formatMatchTime, type Match } from '@/lib/matches';
import { participationLabel } from '@/lib/participation';
import ApiService, { type MatchSummary } from '@/services/api';

const authStore = useAuthStore();
const revoking = ref(false);
const revokeError = ref('');
async function revokeAll() {
  if (revoking.value || !window.confirm('確定登出所有裝置？包含目前使用的裝置。')) return;
  revoking.value = true;
  revokeError.value = '';
  try { await authStore.logoutAll(); }
  catch (e) { revokeError.value = e instanceof Error ? e.message : '撤銷失敗，請稍後再試'; }
  finally { revoking.value = false; }
}
const user = computed(() => authStore.user);
const providers: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', google: 'Google', line: 'LINE' };
const provider = computed(() => providers[user.value?.social_provider ?? ''] ?? user.value?.social_provider);
const matches = ref<Match[]>([]);
const summary = ref<MatchSummary>();
const loading = ref(true);
const error = ref('');

const hosted = (match: Match) => match.organizer_id === user.value?.id;
const accepted = (match: Match) => !hosted(match) && match.participation_status === 'approved';
const stats = computed(() => [
  { label: '發起揪團數', count: summary.value?.hosted ?? matches.value.filter(hosted).length },
  { label: '參與數量', count: summary.value?.joined ?? matches.value.filter(accepted).length },
  { label: '完成數量', count: summary.value?.completed ?? matches.value.filter(m => m.status === 'completed' && (hosted(m) || accepted(m))).length },
]);

function activityStatus(match: Match) {
  if (match.status === 'cancelled') return '已取消';
  if (!hosted(match) && !accepted(match)) return participationLabel(match.participation_status);
  if (match.status === 'completed') return '已完成';
  return hosted(match) ? '進行中' : '已接受';
}

function handleImageError(event: Event) {
  const image = event.target as HTMLImageElement;
  if (image.getAttribute('src') !== '/default-avatar.svg') image.src = '/default-avatar.svg';
}

async function loadActivities() {
  loading.value = true;
  error.value = '';
  try {
    const { data } = await ApiService.getMatchPage('profile');
    summary.value = data.summary;
    matches.value = data.data;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '載入活動失敗';
  } finally {
    loading.value = false;
  }
}

onMounted(loadActivities);
</script>
