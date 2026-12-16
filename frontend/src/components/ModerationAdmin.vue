<template>
  <section aria-labelledby="moderation-title" class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="moderation-title" class="text-xl font-bold text-gray-900">爭議與檢舉案件</h2>
      <label class="flex items-center gap-2 text-sm font-medium">
        案件狀態
        <select v-model="status" :disabled="saving" class="input w-auto" @change="changeStatus">
          <option value="open">待處理</option>
          <option value="resolved">已結案</option>
        </select>
      </label>
    </div>
    <div class="grid gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
      <div class="card min-w-0">
        <p v-if="listError" role="alert" class="text-sm text-red-700">{{ listError }}</p>
        <button v-if="listError" type="button" class="btn-secondary my-2" @click="loadList()">重試</button>
        <p v-if="!cases.length && !listError" class="text-sm text-gray-600">
          {{ loadingList ? '載入中…' : '這個狀態目前沒有案件。' }}
        </p>
        <ul v-if="cases.length" class="divide-y divide-gray-100">
          <li v-for="entry in cases" :key="entry.id">
            <button type="button" :aria-pressed="entry.id === selectedId" :disabled="saving"
              class="w-full rounded-lg p-3 text-left hover:bg-primary-50" :class="{ 'bg-primary-50': entry.id === selectedId }"
              @click="selectCase(entry.id)">
              <span class="block text-sm text-gray-600">{{ entry.automated ? '系統送審' : caseLabels[entry.kind] }} #{{ entry.id }}</span>
              <span class="block break-words font-semibold text-gray-900">{{ entry.match_title }}</span>
              <time class="text-xs text-gray-500">{{ formatModerationTime(entry.created_at) }}</time>
            </button>
          </li>
        </ul>
        <button v-if="nextBefore" type="button" :disabled="loadingList || saving" class="btn-secondary mt-3" @click="loadList(true)">
          {{ loadingList ? '載入中…' : '載入更多案件' }}
        </button>
      </div>

      <article class="card min-w-0 space-y-4">
        <p v-if="detailError" role="alert" class="text-sm text-red-700">{{ detailError }}</p>
        <button v-if="detailError && selectedId !== null" type="button" class="btn-secondary"
          :disabled="loadingDetail || saving" @click="loadDetail(selectedId)">重新載入案件</button>
        <p v-if="loadingDetail" class="text-sm text-gray-600">載入案件中…</p>
        <p v-else-if="!detail && !detailError" class="text-sm text-gray-600">選擇案件以查看回報與處理紀錄。</p>
        <template v-if="detail">
          <div>
            <h3 class="text-lg font-bold">{{ caseLabels[detail.kind] }} #{{ detail.id }}</h3>
            <router-link :to="`/matches/${detail.match_id}`" class="break-words text-primary-700 underline">
              {{ detail.match_title }}（{{ matchStatusNames[detail.match_status] ?? detail.match_status }}）
            </router-link>
            <p class="mt-2 text-sm text-gray-700">
              {{ detail.automated ? '系統自動送審 · 主揪' : '回報人' }}：{{ detail.reporter_name }}（{{ roleFor(detail.reporter_id, detail.reporter_participation) }}）
            </p>
            <p class="text-sm text-gray-700">
              對方：{{ detail.counterpart_name }}（{{ roleFor(detail.counterpart_id, detail.counterpart_participation) }}）
            </p>
          </div>
          <section>
            <h4 class="font-semibold">回報說明</h4>
            <p class="mt-1 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm">{{ detail.reason }}</p>
          </section>
          <section v-if="detail.reviews.length" class="space-y-2">
            <h4 class="font-semibold">原始評價</h4>
            <div v-for="review in detail.reviews" :key="review.id" class="rounded-lg border border-gray-200 p-3 text-sm">
              <p class="break-words font-medium">{{ review.reviewer_name }} 給 {{ review.reviewee_name }} · {{ review.score }} / 5 星</p>
              <p class="text-gray-600">{{ review.hidden ? '已隱藏' : '公開中' }}</p>
              <p v-if="review.comment" class="mt-1 whitespace-pre-wrap break-words">{{ review.comment }}</p>
            </div>
          </section>
          <form v-if="availableActions.length" class="space-y-3 border-t border-gray-100 pt-4" @submit.prevent="submit">
            <label class="block text-sm font-medium">
              處理方式
              <select v-model="selectedAction" class="input mt-1" :disabled="saving" required>
                <option value="" disabled>選擇處理方式</option>
                <option v-for="option in availableActions" :key="option.key" :value="option.key">{{ option.label }}</option>
              </select>
            </label>
            <label class="block text-sm font-medium">
              處理說明（雙方可見）
              <textarea v-model="note" maxlength="1000" rows="3" required class="input mt-1" :disabled="saving" />
            </label>
            <button type="submit" class="btn-primary disabled:opacity-50" :disabled="saving || !selectedAction || !note.trim()">
              {{ saving ? '處理中…' : '儲存並通知雙方' }}
            </button>
          </form>
          <section class="border-t border-gray-100 pt-4" aria-labelledby="moderation-history-title">
            <h4 id="moderation-history-title" class="font-semibold">處理紀錄</h4>
            <p v-if="!detail.history.length" class="mt-1 text-sm text-gray-600">尚無處理紀錄。</p>
            <ol v-else class="mt-2 space-y-3 text-sm">
              <li v-for="event in detail.history" :key="event.id" class="rounded-lg bg-gray-50 p-3">
                <p class="font-medium">{{ actionLabels[event.action] }}<template v-if="event.review_id"> · 評價 #{{ event.review_id }}</template></p>
                <p class="text-gray-600">{{ event.admin_name }} · {{ formatModerationTime(event.created_at) }}</p>
                <p class="mt-1 whitespace-pre-wrap break-words">{{ event.note }}</p>
              </li>
            </ol>
          </section>
        </template>
        <p role="status" class="text-sm text-green-700">{{ confirmation }}</p>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { actionLabels, caseLabels, formatModerationTime, type CaseStatus, type ModerationAction,
  type ModerationCase, type ModerationCaseDetail } from '@/lib/moderation';
import { participationLabel } from '@/lib/participation';
import ApiService, { ApiError } from '@/services/api';

const status = ref<CaseStatus>('open');
const cases = ref<ModerationCase[]>([]);
const nextBefore = ref<number | null>(null);
const selectedId = ref<number | null>(null);
const detail = ref<ModerationCaseDetail | null>(null);
const loadingList = ref(false);
const loadingDetail = ref(false);
const saving = ref(false);
const listError = ref('');
const detailError = ref('');
const confirmation = ref('');
const selectedAction = ref('');
const note = ref('');
let listRequest = 0;
let detailRequest = 0;

const matchStatusNames: Record<string, string> = { open: '進行中', completed: '已完成', cancelled: '已取消' };
const availableActions = computed(() => {
  const entry = detail.value;
  if (!entry) return [];
  const options: { key: string; action: ModerationAction; label: string; review_id?: number }[] = [];
  if (entry.status === 'open' && entry.kind === 'dispute') options.push({ key: 'resolve', action: 'resolve', label: '結案' });
  if (entry.status === 'open' && entry.kind === 'dispute') {
    options.push({ key: 'invalid', action: 'resolve', label: '查證整團無效並結案（取消信用並沖銷獎勵）' });
  }
  if (entry.status === 'open' && entry.kind === 'review' && entry.reviews.length) {
    const alreadyHidden = entry.reviews[0].hidden;
    options.push(alreadyHidden
      ? { key: 'resolve', action: 'resolve', label: '結案（維持隱藏）' }
      : { key: 'keep', action: 'keep', label: '保留評價' });
  }
  for (const review of entry.reviews) {
    const action = review.hidden ? 'restore' : 'hide';
    options.push({ key: `${action}-${review.id}`, action, review_id: review.id,
      label: entry.kind === 'review' ? actionLabels[action] : `${actionLabels[action]}（${review.reviewer_name}）` });
  }
  return options;
});

function roleFor(id: number, participation: string | null) {
  return id === detail.value?.organizer_id ? '主揪' : participationLabel(participation) || '無報名紀錄';
}

async function loadList(more = false) {
  if (more && (loadingList.value || !nextBefore.value)) return;
  const request = ++listRequest;
  loadingList.value = true;
  listError.value = '';
  try {
    const { data } = await ApiService.getModerationCases(status.value, more ? nextBefore.value! : undefined);
    if (request !== listRequest) return;
    cases.value = more ? [...cases.value, ...data.data] : data.data;
    nextBefore.value = data.next_before;
  } catch (err) {
    if (request === listRequest) listError.value = err instanceof Error ? err.message : '無法載入案件';
  } finally {
    if (request === listRequest) loadingList.value = false;
  }
}

async function loadDetail(id: number) {
  const request = ++detailRequest;
  loadingDetail.value = true;
  detailError.value = '';
  try {
    const { data } = await ApiService.getModerationCase(id);
    if (request === detailRequest) detail.value = data.data;
  } catch (err) {
    if (request === detailRequest) detailError.value = err instanceof Error ? err.message : '無法載入案件詳情';
  } finally {
    if (request === detailRequest) loadingDetail.value = false;
  }
}

function selectCase(id: number) {
  selectedId.value = id;
  detail.value = null;
  selectedAction.value = '';
  note.value = '';
  confirmation.value = '';
  void loadDetail(id);
}

function changeStatus() {
  detailRequest++;
  loadingDetail.value = false;
  selectedId.value = null;
  detail.value = null;
  detailError.value = '';
  confirmation.value = '';
  cases.value = [];
  nextBefore.value = null;
  void loadList();
}

async function submit() {
  const entry = detail.value;
  const chosen = availableActions.value.find((option) => option.key === selectedAction.value);
  if (!entry || !chosen || saving.value || loadingDetail.value || !note.value.trim()) return;
  if (chosen.key === 'invalid' && !window.confirm('確定整團未有效完成？本團已領咖啡豆會沖銷，餘額不足將從日後收入抵扣，主揪信用也會重新計算。')) return;
  saving.value = true;
  detailError.value = '';
  confirmation.value = '';
  try {
    await ApiService.decideModerationCase(entry.id, {
      version: entry.version, action: chosen.action, review_id: chosen.review_id, note: note.value.trim(),
      invalidate_match: chosen.key === 'invalid' || undefined,
    });
    selectedAction.value = '';
    note.value = '';
    confirmation.value = '已儲存處理紀錄，並送出站內通知給雙方。';
    await Promise.all([loadDetail(entry.id), loadList()]);
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      selectedAction.value = '';
      await loadDetail(entry.id);
    }
    detailError.value = err instanceof Error ? err.message : '無法儲存處理結果';
  } finally {
    saving.value = false;
  }
}

onMounted(() => loadList());
</script>
