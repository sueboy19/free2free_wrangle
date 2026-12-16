<template>
  <div>
    <Navigation />
    <main class="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
      <h1 class="mb-6 text-2xl font-black sm:text-3xl">站內通知</h1>
      <SecurityInbox v-if="auth.isAdmin" />
      <div v-if="error" class="card mb-4 space-y-2 text-center">
        <p role="alert" class="text-sm text-red-700">{{ error }}</p>
        <button v-if="!notices.length" type="button" class="btn-secondary" @click="load()">重試</button>
      </div>
      <div v-if="!notices.length && !error" class="card text-center text-gray-600" role="status">
        <div class="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-primary-50 text-primary-600">
          <UiIcon name="bell" class="size-7" />
        </div>
        {{ loading ? '載入中…' : '目前沒有站內通知。' }}
      </div>
      <ul v-else class="space-y-3">
        <li v-for="notice in notices" :key="notice.id" class="card space-y-3"
          :class="{ 'border-primary-200': !notice.is_read }">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold text-gray-900">{{ caseLabels[notice.kind] }} · {{ actionLabels[notice.action] }}</h2>
            <span v-if="!notice.is_read" class="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-medium text-primary-800">未讀</span>
          </div>
          <p class="whitespace-pre-wrap break-words text-gray-700">{{ notice.note }}</p>
          <router-link :to="`/matches/${notice.match_id}`" class="block break-words text-sm text-primary-700 underline">
            {{ notice.match_title }}
          </router-link>
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
            <time class="text-sm text-gray-600">{{ formatModerationTime(notice.created_at) }}</time>
            <button v-if="!notice.is_read" type="button" class="btn-secondary text-sm" :disabled="reading.has(notice.id)"
              @click="markRead(notice)">標為已讀</button>
          </div>
        </li>
      </ul>
      <button v-if="nextBefore" type="button" class="btn-secondary mt-4" :disabled="loading" @click="load(true)">
        {{ loading ? '載入中…' : '載入更多通知' }}
      </button>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import Navigation from '@/components/Navigation.vue';
import SecurityInbox from '@/components/SecurityInbox.vue';
import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
import UiIcon from '@/components/UiIcon.vue';
import { actionLabels, caseLabels, formatModerationTime, type ModerationNotice } from '@/lib/moderation';
import ApiService from '@/services/api';

const notices = ref<ModerationNotice[]>([]);
const nextBefore = ref<number | null>(null);
const loading = ref(false);
const error = ref('');
const reading = ref(new Set<number>());

async function load(more = false) {
  if (loading.value || (more && nextBefore.value === null)) return;
  loading.value = true;
  error.value = '';
  try {
    const { data } = await ApiService.getNotifications(more ? nextBefore.value! : undefined);
    notices.value = more ? [...notices.value, ...data.data] : data.data;
    nextBefore.value = data.next_before;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '無法載入站內通知';
  } finally {
    loading.value = false;
  }
}

async function markRead(notice: ModerationNotice) {
  if (notice.is_read || reading.value.has(notice.id)) return;
  reading.value.add(notice.id);
  error.value = '';
  try {
    await ApiService.readNotification(notice.id);
    notice.is_read = 1;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '無法標為已讀';
  } finally {
    reading.value.delete(notice.id);
  }
}

onMounted(() => load());
</script>
