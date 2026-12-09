<template>
  <article class="min-w-0 rounded-xl border border-gray-200 p-4 sm:p-5">
    <h3 class="break-words font-semibold text-gray-900">{{ partner.name }}</h3>
    <div class="mt-3 grid gap-4" :class="{ 'sm:grid-cols-2': sent }">
      <div v-if="sent">
        <p class="text-sm text-gray-600">我給的評價</p>
        <p v-if="sent.hidden" class="text-sm text-gray-500">此評價已隱藏</p>
        <template v-else>
          <p class="font-semibold text-gray-900">{{ sent.score }} / 5 星</p>
          <p v-if="sent.comment" class="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{{ sent.comment }}</p>
        </template>
      </div>
      <form v-else @submit.prevent="submit">
        <fieldset :disabled="saving">
          <legend class="text-sm font-medium text-gray-700">星等</legend>
          <div class="my-2 flex flex-wrap gap-1">
            <label v-for="rating in 5" :key="rating" class="cursor-pointer">
              <input v-model="score" type="radio" :name="`rating-${partner.id}`" :value="rating" class="peer sr-only" />
              <span class="sr-only">{{ rating }} 星</span>
              <span
                aria-hidden="true"
                class="grid h-11 w-11 place-items-center rounded-lg text-2xl peer-focus-visible:ring-2 peer-focus-visible:ring-primary-600"
                :class="rating <= score ? 'bg-amber-50 text-amber-700' : 'bg-gray-50 text-gray-600'"
              >{{ rating <= score ? '★' : '☆' }}</span>
            </label>
          </div>
          <label :for="`review-comment-${partner.id}`" class="text-sm font-medium text-gray-700">留言（選填）</label>
          <textarea :id="`review-comment-${partner.id}`" v-model="comment" maxlength="500" rows="2" class="input mt-1" />
          <p v-if="error" role="alert" class="mt-2 text-sm text-red-700">{{ error }}</p>
          <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="submit" :disabled="!score || saving" class="btn-primary disabled:opacity-50">
              {{ saving ? '送出中…' : '送出評價' }}
            </button>
            <p class="text-sm text-gray-600">評價送出後公開，每人可評一次。</p>
          </div>
        </fieldset>
      </form>
      <div class="border-t border-gray-100 pt-3 sm:border-0 sm:pt-0">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm text-gray-600">收到的評價</p>
          <MatchReport v-if="partner.received?.id && !partner.received.hidden"
            :key="partner.received.id" :match-id="matchId" :review-id="partner.received.id" />
        </div>
        <p v-if="partner.received?.hidden" class="text-sm text-gray-500">此評價已隱藏</p>
        <template v-else-if="partner.received">
          <p class="font-semibold text-gray-900">{{ partner.received.score }} / 5 星</p>
          <p v-if="partner.received.comment" class="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{{ partner.received.comment }}</p>
        </template>
        <p v-else class="text-sm text-gray-500">對方尚未評價</p>
      </div>
      <p role="status" class="sr-only">{{ confirmed ? '已送出評價' : '' }}</p>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { MatchReview, ReviewPartner } from '@/lib/matches';
import ApiService, { ApiError } from '@/services/api';
import MatchReport from '@/components/MatchReport.vue';

const props = defineProps<{ matchId: number; partner: ReviewPartner }>();
const emit = defineEmits<{ refresh: [] }>();
const score = ref(0);
const comment = ref('');
const saving = ref(false);
const error = ref('');
const confirmed = ref<MatchReview | null>(null);
const sent = computed(() => props.partner.sent ?? confirmed.value);

async function submit() {
  if (!score.value || saving.value || sent.value) return;
  saving.value = true;
  error.value = '';
  try {
    const { data } = await ApiService.createReview(props.matchId, {
      reviewee_id: props.partner.id,
      score: score.value,
      comment: comment.value,
    });
    confirmed.value = { ...data.data, hidden: false };
  } catch (err) {
    error.value = err instanceof Error ? err.message : '評價送出失敗，請再試一次';
    if (err instanceof ApiError && err.status === 409) emit('refresh');
  } finally {
    saving.value = false;
  }
}
</script>
