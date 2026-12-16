<template>
  <section aria-label="限時活動">
    <div class="relative flex items-center justify-between overflow-hidden rounded-2xl bg-[#ffebcf] px-4 py-2 text-[#683710] sm:px-6 sm:py-4">
      <div class="relative z-10">
        <p class="text-xs font-bold sm:text-sm">{{ date(event.startsAt) }} – {{ date(event.endsAt - 1) }} · 台灣時間</p>
        <h3 class="my-1 text-2xl font-black sm:my-1.5 sm:text-3xl">{{ event.name }}</h3>
        <p class="flex items-center gap-1 text-sm font-bold tabular-nums text-[#994010]">
          <UiIcon name="clock" class="size-4" />{{ countdown }}
        </p>
      </div>
      <svg class="absolute right-0 top-0 w-28 sm:w-44" viewBox="0 0 160 60" fill="none" aria-hidden="true">
        <path d="M0 -5Q70 42 170 12" stroke="#7c502d" stroke-width="2" />
        <path d="M13 3l18 7-15 14Z" fill="#df6330" /><path d="M38 12l19 4-12 17Z" fill="#37826a" />
        <path d="M64 17l20 1-11 18Z" fill="#ed9a20" /><path d="M92 18l20-1-9 19Z" fill="#df6330" />
        <path d="M120 16l20-3-7 20Z" fill="#37826a" />
      </svg>
      <CoffeeCup class="relative mt-3 w-[30%] max-w-[4.5rem] sm:max-w-24" :sleeve="event.challenges[2].target > 1 ? '#248267' : '#ce5827'" />
    </div>
    <div class="flex items-center justify-between gap-2 sm:mt-2">
      <h4 class="font-extrabold">本週挑戰</h4>
      <button type="button" :disabled="busy" class="flex min-h-11 items-center gap-1 text-sm font-bold text-gray-600"
        @click="emit('refresh')"><UiIcon name="refresh" class="size-4" :class="{ 'animate-spin': busy }" />更新進度</button>
    </div>
    <ul class="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white px-3 sm:px-5">
      <li v-for="c in event.challenges" :key="c.id" class="flex items-center gap-3 py-2 sm:py-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl" :class="labels[c.id].style">
          <UiIcon :name="labels[c.id].icon" class="size-6" />
        </span>
        <div class="min-w-0 grow">
          <p class="flex flex-wrap items-center justify-between gap-x-1 text-sm font-extrabold sm:text-base">
            {{ labels[c.id].name }} {{ c.target }} {{ labels[c.id].unit }}
            <span class="flex items-center gap-1 text-sm" :class="c.claimed ? 'text-accent-mint' : 'text-primary-700'">
              <UiIcon :name="c.claimed ? 'check' : 'bean'" class="size-4" />
              {{ c.claimed ? '已領取' : '+' + c.reward + ' 顆' }}
            </span>
          </p>
          <div class="mt-1.5 flex items-center gap-3">
            <div class="h-2 grow overflow-hidden rounded-full bg-gray-100">
              <div class="h-full rounded-full bg-[#348061]" :style="{ width: Math.min(100, 100 * c.progress / c.target) + '%' }" />
            </div>
            <span class="text-xs font-bold tabular-nums text-accent-mint">{{ c.progress >= c.target ? '已達成' : c.progress + ' / ' + c.target }}</span>
          </div>
        </div>
      </li>
    </ul>
    <p v-if="credited && !event.available" role="status" class="mt-3 text-center text-sm font-bold text-accent-mint">
      已入帳 {{ credited }} 顆咖啡豆
    </p>
    <button v-if="event.available || complete" type="button" class="btn-primary mt-3 w-full text-sm"
      :disabled="busy || !event.available || now >= event.endsAt" @click="emit('claim')">
      {{ complete ? '本週獎勵已領完' : '領取活動獎勵 · ' + event.available + ' 顆' }}
    </button>
    <div v-else class="mt-3 flex gap-2">
      <button v-if="pendingFarm" type="button" class="btn-secondary grow px-2 text-sm" @click="emit('close')">回莊園做任務</button>
      <router-link v-if="pendingMatch" class="btn-secondary grow px-2 text-sm" to="/matches">找揪團 <UiIcon name="arrow" /></router-link>
    </div>
    <p class="mt-3 text-xs leading-relaxed text-gray-600 sm:text-sm">
      只計本週個人收成、每日任務及見面時間在本週的已完成揪團。週一 00:00 換檔，未領獎勵會失效。
    </p>
    <p class="mt-2 text-sm font-bold text-[#8c4719]">下週預告 · {{ event.next }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { FarmEvent } from '../../../shared/farmEvents';
import CoffeeCup from './CoffeeCup.vue';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ event: FarmEvent; now: number; busy: boolean; credited: number }>();
const emit = defineEmits<{ claim: []; close: []; refresh: [] }>();
const labels = {
  crop: { name: '收成咖啡豆', unit: '顆', icon: 'basket', style: 'bg-[#e2f2db] text-[#30633f]' },
  tasks: { name: '完成每日任務', unit: '項', icon: 'calendar', style: 'bg-[#ffefd5] text-[#a8530a]' },
  matches: { name: '完成揪團', unit: '次', icon: 'users', style: 'bg-[#ffe7df] text-[#b84217]' },
} as const;
const complete = computed(() => props.event.challenges.every(c => c.claimed));
const pendingFarm = computed(() => props.event.challenges.some(c => c.id !== 'matches' && !c.claimed));
const pendingMatch = computed(() => props.event.challenges.some(c => c.id === 'matches' && !c.claimed));
const date = (time: number) => new Date(time).toLocaleDateString('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric',
});
const countdown = computed(() => {
  const seconds = Math.ceil((props.event.endsAt - props.now) / 1000);
  if (seconds <= 0) return '本期已結束';
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return '剩餘 ' + (seconds >= 86400 ? Math.floor(seconds / 86400) + ' 天 ' : '') + clock;
});
</script>
