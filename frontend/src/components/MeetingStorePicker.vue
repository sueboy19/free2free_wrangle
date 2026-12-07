<template>
  <section aria-label="常用門市" class="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
    <label for="meeting-store-search" class="label">搜尋常用門市</label>
    <input id="meeting-store-search" v-model="search" type="search" class="input bg-white"
      maxlength="120" placeholder="輸入門市名稱或地址" aria-describedby="meeting-store-source" />
    <p id="meeting-store-source" class="text-sm text-gray-600">搜尋此品牌與地區中，你開團用過的門市。</p>
    <p v-if="loading" class="text-sm text-gray-600" role="status">正在搜尋常用門市…</p>
    <p v-else-if="failed" class="text-sm text-gray-600" role="status">暫時無法載入常用門市，可直接填寫門市資料。</p>
    <p v-else-if="stores.length === 0" class="text-sm text-gray-600" role="status">沒有符合的常用門市，可直接填寫門市資料。</p>
    <ul v-else class="max-h-56 space-y-1 overflow-y-auto">
      <li v-for="store in stores" :key="JSON.stringify([store.name, store.address])">
        <button type="button" class="block min-h-11 w-full break-words rounded-lg bg-white px-3 py-2 text-left hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
          @click="$emit('select', store)">
          <span class="block text-sm font-semibold text-gray-900">{{ store.name }}</span>
          <span class="block text-sm text-gray-600">{{ store.address }}</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { MeetingStore } from '@/lib/matches';
import ApiService from '@/services/api';

const props = defineProps<{ brand: string; city: string; district: string }>();
defineEmits<{ select: [store: MeetingStore] }>();

const search = ref('');
const keyword = computed(() => search.value.trim());
const stores = ref<MeetingStore[]>([]);
const loading = ref(true);
const failed = ref(false);

watch(keyword, (q, _, onCleanup) => {
  const request = new AbortController();
  loading.value = true;
  failed.value = false;
  stores.value = [];
  const timer = window.setTimeout(async () => {
    try {
      const response = await ApiService.getMeetingStores({
        brand: props.brand,
        meeting_city: props.city,
        meeting_district: props.district,
        q: q || undefined,
      }, request.signal);
      if (!request.signal.aborted) stores.value = response.data.data;
    } catch {
      if (!request.signal.aborted) failed.value = true;
    } finally {
      if (!request.signal.aborted) loading.value = false;
    }
  }, q ? 250 : 0);
  onCleanup(() => {
    window.clearTimeout(timer);
    request.abort();
  });
}, { immediate: true });
</script>
