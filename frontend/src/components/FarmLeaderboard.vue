<template>
  <section aria-label="莊園排行榜">
    <div class="mb-3 flex items-center justify-between gap-2">
      <div class="flex rounded-full border border-[#d3dcef] bg-white p-0.5" role="group" aria-label="排名方式">
        <button type="button" v-for="m in metrics" :key="m.id" :aria-pressed="metric === m.id"
          class="min-h-11 rounded-full px-3 text-sm font-bold sm:px-5"
          :class="metric === m.id ? 'bg-[#345388] text-white' : 'text-gray-600'" @click="metric = m.id">{{ m.name }}</button>
      </div>
      <button type="button" class="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-gray-600"
        :disabled="loading" @click="reload"><UiIcon name="refresh" class="size-4" :class="{ 'animate-spin': loading }" />更新</button>
    </div>
    <div class="flex items-center justify-between gap-2 rounded-2xl bg-[#e6efff] px-4 py-3 text-[#233e66] sm:px-6">
      <div>
        <p class="flex items-center gap-1.5 text-sm font-bold"><UiIcon name="podium" />我的排名</p>
        <p class="mt-1 flex flex-wrap items-baseline gap-x-3 font-black" aria-live="polite">
          <span class="text-2xl">{{ board ? board.myRank ? '第 ' + board.myRank + ' 名' : '尚未上榜' : '—' }}</span>
          <span v-if="board">{{ score(board.myScore) }}</span>
        </p>
      </div>
      <CoffeeCup gold sleeve="#426aa7" class="w-20 shrink-0 sm:w-24" />
    </div>
    <div class="mt-3 flex items-center justify-between gap-2">
      <div role="group" aria-label="排行範圍" class="flex gap-4">
        <button v-for="s in scopes" :key="s.id" type="button" :aria-pressed="scope === s.id"
          class="min-h-11 border-b-2 text-sm font-extrabold"
          :class="scope === s.id ? 'border-primary-600 text-primary-700' : 'border-transparent text-gray-600'"
          @click="scope = s.id">{{ s.name }}</button>
      </div>
      <span class="text-xs font-medium text-gray-600">前 20 位 · 同分並列</span>
    </div>
    <p v-if="failed" class="py-6 text-center text-sm text-red-800" role="alert">無法載入排行榜，請點「更新」重試。</p>
    <p v-else-if="!board" class="py-6 text-center" role="status">載入排行榜中…</p>
    <template v-else>
      <ol v-if="board.entries.length" class="mt-2 divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <li v-for="(entry, i) in board.entries" :key="i" class="flex items-center gap-2 px-3 py-2.5 text-sm sm:gap-4 sm:px-5 sm:text-base"
          :class="{ 'bg-[#e8f5e9] text-[#175739]': entry.mine }">
          <span class="grid size-8 shrink-0 place-items-center rounded-full font-black tabular-nums"
            :class="medals[entry.rank - 1] ?? 'text-gray-600'">
            <span class="sr-only">第</span>{{ entry.rank }}<span class="sr-only">名</span>
          </span>
          <span class="min-w-0 truncate font-bold" :title="entry.name">{{ entry.name }}</span>
          <span v-if="entry.mine" class="rounded-md bg-[#246848] px-1.5 py-0.5 text-xs text-white">我</span>
          <span class="ml-auto shrink-0 font-black tabular-nums">{{ score(entry.score) }}</span>
        </li>
      </ol>
      <p v-else class="py-4 text-center text-sm font-bold">這週還沒有人上榜，來收成第一批咖啡豆吧！</p>
      <button v-if="!board.myRank && metric === 'crop'" class="btn-secondary mt-3 w-full text-sm" type="button"
        @click="emit('close')">回莊園收成</button>
      <button v-if="scope === 'friends' && !board.entries.some(e => !e.mine)" type="button"
        class="mt-2 min-h-11 w-full text-sm font-bold text-accent-mint" @click="emit('trees')">到雙人咖啡樹邀請好友</button>
    </template>
    <p class="mt-3 text-xs leading-relaxed text-gray-600 sm:text-sm">
      {{ metric === 'crop' ? '每週一台灣時間 00:00 重置。只算個人莊園收成，獎勵與雙人樹不計入，升級不扣分。' : '依目前莊園等級排名，跨週保留。' }}
      {{ scope === 'all' ? '全站榜使用莊園化名。' : '好友榜只顯示你與共同種樹的好友。' }}
    </p>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useEventListener } from '@vueuse/core';
import ApiService from '@/services/api';
import type { BoardMetric, BoardScope, Leaderboard } from '../../../shared/farmEvents';
import UiIcon from './UiIcon.vue';
import CoffeeCup from './CoffeeCup.vue';

const props = defineProps<{ startsAt: number }>();
const emit = defineEmits<{ close: []; trees: [] }>();
const metrics = [{ id: 'crop', name: '本週收成' }, { id: 'level', name: '莊園等級' }] as const;
const scopes = [{ id: 'all', name: '全站榜' }, { id: 'friends', name: '好友榜' }] as const;
const medals = ['bg-[#ffe195] text-[#784205]', 'bg-[#dfe6f1] text-[#374963]', 'bg-[#f7d1b4] text-[#823b15]'];
const metric = ref<BoardMetric>('crop');
const scope = ref<BoardScope>('all');
const board = ref<Leaderboard>();
const failed = ref(false);
const loading = ref(false);
const score = (value: number) => metric.value === 'crop' ? value.toLocaleString() + ' 顆' : 'Lv.' + value;

let request = 0;
async function reload() {
  const id = ++request;
  failed.value = false;
  loading.value = true;
  try {
    const result = await ApiService.getLeaderboard(metric.value, scope.value);
    if (id === request) board.value = result.data.data;
  } catch {
    if (id === request) {
      failed.value = true;
      board.value = undefined;
    }
  } finally {
    if (id === request) loading.value = false;
  }
}

watch([scope, metric, () => props.startsAt], () => {
  board.value = undefined;
  void reload();
}, { immediate: true });
useEventListener(document, 'visibilitychange', () => {
  if (!document.hidden) void reload();
});
</script>
