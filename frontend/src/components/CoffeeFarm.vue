<template>
  <section aria-labelledby="farm-title" class="farm-grid">
    <div v-if="!farm" class="card-elevated col-span-full flex min-h-48 flex-col items-center justify-center gap-3">
      <h2 id="farm-title" class="text-xl font-black">我的咖啡莊園</h2>
      <template v-if="error">
        <p role="alert">{{ error }}</p>
        <button class="btn-secondary" @click="refresh">重新載入莊園</button>
      </template>
      <p v-else role="status" class="flex items-center gap-2"><span class="spinner size-5" />載入莊園中…</p>
    </div>
    <template v-else>
      <div class="farm-card flex flex-col">
        <div class="relative">
          <FarmLandscape :level="farm.level" :placed="farm.decor.placed" />
          <div class="absolute left-4 top-4 sm:left-7 sm:top-6">
            <div class="flex items-center text-[#203e32]">
              <h2 id="farm-title" class="text-[22px] font-black tracking-wide text-inherit sm:text-3xl">
                我的咖啡莊園
              </h2>
              <button type="button" class="-my-1 grid size-11 place-items-center rounded-full hover:bg-white/50"
                aria-label="莊園說明與升級費用" aria-haspopup="dialog" @click="guide?.showModal()">
                <UiIcon name="info" />
              </button>
            </div>
            <div class="mt-1.5 flex items-center gap-2 text-sm font-bold text-[#274a38] sm:mt-2 sm:text-base">
              <span class="rounded-full bg-[#265940] px-3 py-1 text-xs font-black text-white sm:text-sm">Lv.{{ farm.level }}</span>
              {{ current.name }}
            </div>
          </div>
        </div>
        <div class="grid grow grid-cols-2 divide-x divide-gray-200 py-4 sm:py-5">
          <div class="stat">
            <div class="stat-head">
              <UiIcon name="basket" class="text-accent-mint" />待收成
              <strong>{{ available.toLocaleString() }}</strong>
            </div>
            <p class="detail">每小時 {{ current.rate }} 顆 · {{ full ? '已滿倉' : '上限 ' + capacity.toLocaleString() + ' 顆' }}</p>
            <button type="button" class="action bg-[#287155] text-white hover:bg-[#1d583f]"
              :disabled="busy || !available" @click="act('harvest')">
              {{ available ? '收成咖啡豆' : countdown + ' 後收成' }}
            </button>
          </div>
          <div class="stat">
            <div class="stat-head">
              <UiIcon name="bean" class="text-primary-700" />咖啡豆
              <strong>{{ farm.beans.toLocaleString() }}</strong>
            </div>
            <template v-if="next">
              <p class="detail">升級後每小時 {{ next.rate }} 顆</p>
              <button type="button" class="action bg-primary-600 text-white hover:bg-primary-700"
                :disabled="busy || farm.beans < current.cost" @click="act('upgrade')">
                升級莊園 · {{ current.cost.toLocaleString() }} 顆
              </button>
            </template>
            <p v-else class="detail">已達最高等級</p>
          </div>
        </div>
        <p v-if="error" class="flex flex-wrap items-center justify-center gap-2 px-4 pb-3 text-sm text-red-800" role="alert">
          {{ error }}
          <button class="min-h-11 font-bold underline" :disabled="busy" @click="refresh">重新整理</button>
        </p>
      </div>
      <section aria-labelledby="tasks-title" class="farm-card flex flex-col px-4 py-5 sm:p-6 lg:p-7">
        <div class="flex items-center justify-between gap-3">
          <h3 id="tasks-title" class="text-xl font-black sm:text-2xl">每日任務</h3>
          <span class="text-sm font-bold text-accent-mint">{{ done }} / {{ tasks.length }} 完成</span>
        </div>
        <div class="mb-2 mt-3 flex gap-1.5 sm:mb-3 sm:mt-4" aria-hidden="true">
          <span v-for="i in tasks.length" :key="i" class="h-1.5 flex-1 rounded-full"
            :class="i <= done ? 'bg-accent-mint' : 'bg-gray-100'" />
        </div>
        <ul class="flex grow flex-col divide-y divide-gray-100">
          <li v-for="task in tasks" :key="task.id" class="flex grow items-center gap-3 py-2.5 sm:gap-3.5">
            <span class="grid size-10 shrink-0 place-items-center rounded-2xl sm:size-11" :class="task.color">
              <UiIcon :name="task.icon" class="size-6" />
            </span>
            <div class="grow">
              <p class="text-[15px] font-bold sm:text-base">{{ task.label }}</p>
              <p class="mt-0.5 flex items-center gap-1 text-sm font-semibold text-primary-700">
                <UiIcon name="bean" class="size-4" />+{{ dailyRewards[task.id] }} 顆
              </p>
            </div>
            <span v-if="farm.completed[task.id]" class="flex items-center gap-1 text-sm font-bold text-accent-mint">
              <UiIcon name="check" class="size-4" />已完成
            </span>
            <button v-else type="button" class="min-h-11 rounded-full bg-primary-50 px-4 text-sm font-bold text-primary-700 hover:bg-primary-100"
              :disabled="busy || (task.id === 'harvest' && !available)" @click="act(task.id)">
              {{ task.id === 'harvest' && !available ? '生長中' : task.cta }}
            </button>
          </li>
        </ul>
        <p class="mt-2 flex items-center gap-1.5 text-xs font-medium text-gray-600 sm:text-sm">
          <UiIcon name="clock" class="size-4" />每日 00:00 重置（台灣時間）
        </p>
      </section>
      <div class="col-span-full flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-[#eed3a1] bg-[#fff4da] px-4 py-3 sm:px-6">
        <div class="flex items-center gap-3">
          <svg viewBox="0 0 100 100" aria-hidden="true" class="size-14 shrink-0"><FarmOrnament :item="nextGift?.id ?? 'royalCart'" /></svg>
          <div>
            <h3 class="font-black text-[#73360d]">有效開團一次，主揪得 {{ hostBeans }} 顆</h3>
            <p class="mt-1 text-sm text-[#79481b]">雙方確認才計入 · 已成功 {{ farm.collection.credit.successful }} 團</p>
            <p v-if="nextGift && nextGift.goal > farm.collection.counts.verifiedHost" class="mt-1 text-sm font-bold text-accent-mint">
              再成功 {{ nextGift.goal - farm.collection.counts.verifiedHost }} 團，解鎖{{ decorCatalog[nextGift.id].name }}（限符合獎勵的團）
            </p>
            <router-link v-else-if="nextGift" class="mt-1 inline-flex items-center text-sm font-bold text-accent-mint" to="/?farm=rewards">
              領取{{ decorCatalog[nextGift.id].name }} <UiIcon name="arrow" class="size-4"/>
            </router-link>
          </div>
        </div>
        <router-link v-if="farm.collection.confirmMatchId" class="btn-primary ml-auto px-4 text-sm"
          :to="'/matches/' + farm.collection.confirmMatchId + '#confirm-meeting'">有揪團待確認</router-link>
        <router-link v-else class="btn-primary ml-auto px-4 text-sm" to="/matches/create">我要開團 <UiIcon name="arrow" class="size-4"/></router-link>
      </div>
      <FarmJournal v-if="farm.collection" :collection="farm.collection" :busy="busy" :error="error" :credited="credited"
        :event="farm.event" :now="farm.serverTime + elapsed" :event-credit="eventCredit" :debt="farm.debt" :version="farm.version"
        :decor="farm.decor" :level="farm.level" :beans="farm.beans" @decorate="decorate"
        @claim="act('rewards')" @equip="act('title', { title: $event })" @close="credited = eventCredit = 0" @harvest="refresh"
        @event-claim="act('event', { startsAt: farm.event.startsAt })" />
      <dialog ref="guide" aria-labelledby="guide-title"
        class="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-4 text-gray-800 shadow-xl backdrop:bg-gray-950/50 sm:p-6">
        <div class="flex items-center justify-between">
          <h3 id="guide-title" class="text-xl font-black">莊園說明與升級費用</h3>
          <button type="button" autofocus class="grid size-11 place-items-center rounded-full hover:bg-gray-100"
            aria-label="關閉說明" @click="guide?.close()"><UiIcon name="close" /></button>
        </div>
        <p class="my-3 text-sm leading-relaxed">
          離線時也會生產咖啡豆，最多累積 {{ STORAGE_HOURS }} 小時的產量。收成後才能用豆子升級，每天第一次收成再送 {{ dailyRewards.harvest }} 顆。
        </p>
        <p v-if="next" class="mb-3 text-sm font-bold text-accent-mint">
          {{ farm.beans < current.cost ? '升級至「' + next.name + '」還差 ' + (current.cost - farm.beans).toLocaleString() + ' 顆。' : '現在可以升級至「' + next.name + '」。' }}
        </p>
        <table class="w-full text-right text-sm tabular-nums">
          <thead class="text-gray-600">
            <tr><th class="py-2 text-left">莊園等級</th><th>每小時</th><th>升下一級</th></tr>
          </thead>
          <tbody>
            <tr v-for="(stage, i) in farmLevels" :key="stage.name" class="border-t border-gray-100"
              :class="{ 'bg-green-50 font-bold text-accent-mint': farm.level === i + 1 }"
              :aria-current="farm.level === i + 1 ? 'step' : undefined">
              <th scope="row" class="py-2 text-left font-medium">Lv.{{ i + 1 }} {{ stage.name }}</th>
              <td>{{ stage.rate }} 顆</td>
              <td>{{ stage.cost ? stage.cost.toLocaleString() + ' 顆' : '滿級' }}</td>
            </tr>
          </tbody>
        </table>
      </dialog>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useEventListener, useIntervalFn } from '@vueuse/core';
import { useToast } from 'vue-toastification';
import ApiService, { ApiError, type FarmOptions } from '@/services/api';
import {
  BEAN_UNITS, STORAGE_HOURS, dailyRewards, farmLevels, productionAfter, type FarmAction, type FarmState,
} from '../../../shared/coffeeFarm';
import FarmLandscape from './FarmLandscape.vue';
import FarmOrnament from './FarmOrnament.vue';
import { hostBeans } from '../../../shared/farmCollection';
import FarmJournal from './FarmJournal.vue';
import { decorCatalog, hostGifts, type DecorAction, type DecorId } from '../../../shared/farmDecor';
import UiIcon from './UiIcon.vue';

const tasks = [
  { id: 'checkin', label: '每日簽到', cta: '簽到', icon: 'calendar', color: 'bg-[#ffefd5] text-[#a8530a]' },
  { id: 'harvest', label: '收成一次', cta: '收成', icon: 'basket', color: 'bg-[#e2f2db] text-[#30633f]' },
  { id: 'offers', label: '逛逛咖啡優惠', cta: '去看看', icon: 'ticket', color: 'bg-[#ffe7df] text-[#b84217]' },
] as const;

const toast = useToast();
const guide = ref<HTMLDialogElement>();
const farm = ref<FarmState>();
const nextGift = computed(() => hostGifts.find(gift => !farm.value?.decor.owned.includes(gift.id)));
const error = ref('');
const credited = ref(0);
const eventCredit = ref(0);
const busy = ref(false);
const elapsed = ref(0);
let received = 0;

const current = computed(() => farmLevels[farm.value!.level - 1]);
const next = computed(() => farmLevels[farm.value!.level]);
const capacity = computed(() => current.value.rate * STORAGE_HOURS);
const units = computed(() => productionAfter(farm.value!.productionUnits, elapsed.value, current.value.rate));
const available = computed(() => Math.floor(units.value / BEAN_UNITS));
const full = computed(() => available.value >= capacity.value);
const done = computed(() => Object.values(farm.value!.completed).filter(Boolean).length);
const countdown = computed(() => {
  const seconds = Math.ceil((BEAN_UNITS - units.value) / current.value.rate / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
});

function display(state: FarmState) {
  if (state.event?.startsAt !== farm.value?.event?.startsAt) eventCredit.value = 0;
  farm.value = state;
  received = performance.now();
  elapsed.value = 0;
}

async function refresh() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    display((await ApiService.getFarm()).data.data);
  } catch {
    error.value = '暫時無法同步莊園，請稍後重試。';
  } finally {
    busy.value = false;
  }
}

function decorate(action: DecorAction, item: DecorId) {
  return act(action, { item, price: action === 'buy' ? decorCatalog[item].price : undefined });
}

async function act(action: FarmAction, options: FarmOptions = {}) {
  const before = farm.value;
  if (!before || busy.value) return;
  busy.value = true;
  error.value = '';
  if (action === 'offers') document.getElementById('coffee-offers')?.scrollIntoView();
  try {
    const { data } = await ApiService.updateFarm(action, before.version, options);
    display(data.data);
    if (options.item) return;
    const gained = data.data.beans - before.beans;
    if (before.debt > data.data.debt) {
      toast.success(`本次抵扣 ${before.debt - data.data.debt} 顆，實際入帳 ${gained} 顆`);
      return;
    }
    if (action === 'event') {
      eventCredit.value = gained;
      return;
    }
    if (action === 'rewards') {
      credited.value = gained;
      return;
    }
    if (action === 'title') return;
    const message = action === 'upgrade' ? `升級至 Lv.${data.data.level} ${current.value.name}！`
      : action === 'harvest' && !before.completed.harvest ? `收成與任務獎勵共獲得 ${gained} 顆咖啡豆`
      : `獲得 ${gained} 顆咖啡豆`;
    toast.success(message, { timeout: 2400 });
  } catch (err) {
    const message = err instanceof ApiError ? err.message : '莊園操作失敗，請稍後再試。';
    if (err instanceof ApiError && err.status === 409) {
      busy.value = false;
      await refresh();
      if (options.item && !error.value) error.value = message;
    } else {
      error.value = message;
    }
    toast.error(message);
  } finally {
    busy.value = false;
  }
}

onMounted(refresh);
useEventListener(document, 'visibilitychange', () => {
  if (!document.hidden) void refresh();
});
useIntervalFn(() => {
  if (!farm.value || document.hidden) return;
  elapsed.value = Math.floor(performance.now() - received);
  if (farm.value.serverTime + elapsed.value >= farm.value.resetsAt && !error.value) void refresh();
}, 1000);
</script>

<style scoped>
.farm-grid {
  @apply grid gap-4 lg:gap-6;
}
@media (min-width: 960px) {
  .farm-grid { grid-template-columns: minmax(0, 1.9fr) minmax(330px, 1fr); }
}
.farm-card { @apply min-w-0 overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-card; }
.stat { @apply flex min-w-0 flex-col justify-center px-3 sm:px-7; }
.stat-head { @apply flex flex-wrap items-center gap-x-1 text-sm font-bold sm:gap-x-2 sm:text-base; }
.stat-head strong { @apply ml-auto text-2xl font-black leading-tight tabular-nums sm:text-3xl; }
.stat-head svg { @apply sm:size-6; }
.detail { @apply mb-3 mt-1 text-xs font-medium text-gray-600 sm:text-sm; }
.action { @apply min-h-11 rounded-xl px-1 py-2 text-sm font-bold transition-colors sm:text-base; }
@media (max-width: 359px) {
  .stat { @apply px-2; }
  .detail, .action { font-size: 12px; }
  .stat-head svg { display: none; }
}
</style>
