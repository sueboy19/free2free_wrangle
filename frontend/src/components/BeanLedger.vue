<template>
  <details class="mt-3 rounded-2xl border border-[#ebd8b3] bg-white px-4" @toggle="opened">
    <summary class="cursor-pointer py-3 text-sm font-bold text-primary-800">咖啡豆收支明細</summary>
    <p v-if="message" role="alert" class="pb-3 text-sm text-red-700">{{ message }}</p>
    <p v-else-if="!rows.length" class="pb-3 text-sm text-gray-600">{{ busy ? '載入中…' : '尚無收支紀錄' }}</p>
    <ol class="divide-y divide-gray-100">
      <li v-for="row in rows" :key="row.id" class="flex items-center justify-between gap-3 py-3 text-sm">
        <div>
          <p class="font-bold">{{ names[row.reason.split(':')[0]] || '莊園異動' }}{{ row.match_id ? ' · 揪團 #' + row.match_id : '' }}</p>
          <time class="text-xs text-gray-600">{{ new Date(row.created_at * 1000).toLocaleString('zh-TW') }}</time>
        </div>
        <div class="shrink-0 text-right">
          <strong :class="row.delta < 0 ? 'text-red-700' : 'text-green-800'">{{ row.delta > 0 ? '+' : '' }}{{ row.delta }}</strong>
          <p class="text-xs text-gray-600">餘額 {{ row.balance }}{{ row.debt ? ' · 待扣 ' + row.debt : '' }}</p>
        </div>
      </li>
    </ol>
    <button v-if="cursor || message" type="button" class="btn-secondary mb-3 text-sm" :disabled="busy" @click="load()">{{ message ? '重試' : '載入更多明細' }}</button>
  </details>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { apiClient } from '@/services/api';
const props = defineProps<{ version: number }>();
const names: Record<string,string> = {
  opening: '期初餘額', rewards: '揪團獎勵', event: '限時活動', harvest: '收成與任務',
  offers: '瀏覽優惠', checkin: '每日簽到', upgrade: '莊園升級', buy: '裝飾購買', tree: '雙人樹收成', reversal: '無效揪團沖銷',
};
interface Entry { id: number; reason: string; created_at: number; delta: number; debt: number; balance: number; match_id?: number }
const rows = ref<Entry[]>([]);
const cursor = ref<string>();
const busy = ref(false);
const message = ref('');
let visible = false;
let generation = 0;
function opened(e: Event) {
  visible = (e.target as HTMLDetailsElement).open;
  if (visible) void load(true);
}
watch(() => props.version, () => { if (visible) void load(true); });
async function load(reset = false) {
  const current = ++generation;
  if (reset) { rows.value = []; cursor.value = undefined; }
  message.value = '';
  busy.value = true;
  try {
    const { data } = await apiClient.get('/farm/ledger', { params: { limit: 15, cursor: cursor.value } });
    if (current !== generation) return;
    rows.value.push(...data.data);
    cursor.value = data.next_cursor;
  } catch { if (current === generation) message.value = '明細暫時無法載入'; }
  finally { if (current === generation) busy.value = false; }
}
</script>
