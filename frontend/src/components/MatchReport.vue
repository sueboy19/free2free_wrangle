<template>
  <div>
    <button type="button" class="btn-secondary text-sm" @click="open">
      {{ reviewId ? '檢舉' : '回報爭議' }}
    </button>
    <dialog ref="dialog" :aria-label="title"
      class="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-5 shadow-xl backdrop:bg-slate-950/50 sm:p-6"
      @cancel="blockCancelWhileSaving">
      <h2 class="text-xl font-bold text-gray-900">{{ title }}</h2>
      <div v-if="receipt" class="mt-4 space-y-4">
        <p role="status">已送出案件 #{{ receipt }}。處理結果會送到站內通知。</p>
        <button type="button" class="btn-primary" @click="dialog?.close()">關閉</button>
      </div>
      <form v-else class="mt-3 space-y-4" @submit.prevent="submit">
        <p class="text-sm text-gray-600">說明只供管理者審查。請描述具體情況，並避免填寫個人聯絡或付款資料。</p>
        <label v-if="partners.length > 1" class="block text-sm font-medium">
          回報對象
          <select v-model="counterpartId" required :disabled="saving" class="input mt-1">
            <option :value="null" disabled>請選擇對象</option>
            <option v-for="partner in partners" :key="partner.id" :value="partner.id">{{ partner.name }}</option>
          </select>
        </label>
        <p v-else-if="partners.length === 1" class="text-sm text-gray-700">回報對象：{{ partners[0].name }}</p>
        <label class="block text-sm font-medium">
          {{ reviewId ? '檢舉原因' : '爭議說明' }}
          <textarea v-model="reason" required maxlength="1000" :disabled="saving" rows="4" class="input mt-1" />
        </label>
        <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" class="btn-secondary" :disabled="saving" @click="dialog?.close()">取消</button>
          <button type="submit" class="btn-primary disabled:opacity-50"
            :disabled="saving || !reason.trim() || (!reviewId && !counterpartId)">
            {{ saving ? '送出中…' : '送出回報' }}
          </button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DisputePartner } from '@/lib/moderation';
import ApiService from '@/services/api';

const props = withDefaults(defineProps<{ matchId: number; reviewId?: number; partners?: DisputePartner[] }>(), {
  partners: () => [],
});
const title = computed(() => props.reviewId ? '檢舉評價' : '回報爭議');
const dialog = ref<HTMLDialogElement | null>(null);
const counterpartId = ref<number | null>(null);
const reason = ref('');
const error = ref('');
const receipt = ref<number | null>(null);
const saving = ref(false);

function open() {
  if (!props.reviewId && receipt.value) {
    receipt.value = null;
    counterpartId.value = null;
  }
  if (!props.reviewId && props.partners.length === 1) counterpartId.value = props.partners[0].id;
  dialog.value?.showModal();
}

function blockCancelWhileSaving(event: Event) {
  if (saving.value) event.preventDefault();
}

async function submit() {
  if (saving.value || receipt.value || !reason.value.trim()) return;
  const counterpart = counterpartId.value;
  if (!props.reviewId && (counterpart === null || !props.partners.some(({ id }) => id === counterpart))) {
    error.value = '請選擇回報對象';
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const { data } = props.reviewId
      ? await ApiService.reportReview(props.reviewId, reason.value.trim())
      : await ApiService.reportDispute(props.matchId, counterpart!, reason.value.trim());
    receipt.value = data.data.id;
    reason.value = '';
  } catch (err) {
    error.value = err instanceof Error ? err.message : '回報送出失敗，請再試一次';
  } finally {
    saving.value = false;
  }
}
</script>
