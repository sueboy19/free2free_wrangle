<template>
  <section class="card mb-6" aria-labelledby="alerts-heading">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 id="alerts-heading" class="text-lg font-black">管理員資安通知</h2>
      <button class="btn-secondary text-sm" :disabled="busy" @click="load()">重新整理</button>
    </div>
    <p class="my-2 text-sm text-gray-600">保留最近 30 天。短時間重複的異常會合併顯示。</p>
    <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
    <p v-else-if="!items.length" role="status">{{ busy ? '讀取中…' : '尚無資安通知' }}</p>
    <ul class="divide-y divide-gray-100">
      <li v-for="row in items" :key="row.id" class="py-3">
        <strong :class="row.status >= 400 || ['auth_error','admin_burst','rapid'].includes(row.kind) ? 'text-red-700' : 'text-gray-900'">
          {{ labels[row.kind] || row.kind }}
        </strong>
        <span v-if="row.unread" class="ml-2 text-xs text-primary-700">新通知</span>
        <p class="break-words text-sm text-gray-700">{{ row.action }} · {{ row.status }} {{ row.actor ? ' · 帳號 #' + row.actor : '' }}</p>
        <time class="text-xs text-gray-600">{{ new Date(row.created_at * 1000).toLocaleString('zh-TW') }}</time>
      </li>
    </ul>
    <div class="flex flex-wrap gap-3">
      <button v-if="items[0]?.unread" class="btn-primary text-sm" :disabled="busy" @click="read">全部標為已讀</button>
      <button v-if="before" class="btn-secondary text-sm" :disabled="busy" @click="load(true)">較早的告警</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { apiClient } from '@/services/api';
interface Notice { id: number; kind: string; actor: number | null; action: string; status: number; unread: number; created_at: number }
const labels: Record<string,string> = {
  admin_burst: '管理操作頻率異常',
  admin_login: '管理員已登入', admin_action: '管理員操作', admin_error: '管理員操作失敗',
  denied: '權限遭拒', auth_error: '登入或憑證異常', rate: '請求超限', unavailable: '限流服務異常', rapid: '揪團頻率異常，請至後台審查',
};
const items = ref<Notice[]>([]);
const busy = ref(false);
const before = ref<number | null>(null);
const error = ref('');
async function load(more = false) {
  busy.value = true;
  error.value = '';
  try {
    const { data } = await apiClient.get('/admin/security', { params: more ? { before: before.value } : {} });
    items.value = more ? items.value.concat(data.data) : data.data;
    before.value = data.next_before;
  } catch { error.value = '無法載入資安通知，請重試'; }
  finally { busy.value = false; }
}
async function read() {
  busy.value = true;
  try {
    await apiClient.post('/admin/security/read', { id: items.value[0].id });
    items.value.forEach(row => row.unread = 0);
    window.dispatchEvent(new Event('security-read'));
  } catch { error.value = '更新失敗，請重新整理'; }
  finally { busy.value = false; }
}
onMounted(() => load());
</script>
