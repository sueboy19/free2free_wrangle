<template>
  <div class="journal-grid col-span-full grid grid-cols-4 rounded-3xl border border-gray-200 bg-white py-2 shadow-card sm:py-3 lg:grid-cols-8">
    <button v-for="item in sections" :key="item.id" type="button" aria-haspopup="dialog"
      class="group flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 sm:max-lg:flex-row sm:max-lg:gap-2 xl:flex-row xl:gap-2"
      @click="open(item.id)">
      <span class="relative grid size-10 shrink-0 place-items-center rounded-2xl transition-transform group-hover:-translate-y-0.5 sm:size-11"
        :class="item.style">
        <UiIcon :name="item.icon" class="size-6 sm:size-7" />
        <span v-if="needsAttention(item.id)" class="absolute right-0 top-0 size-3 rounded-full bg-primary-500 ring-2 ring-white" />
      </span>
      <span class="min-w-0 sm:max-lg:text-left xl:text-left">
        <span class="block text-sm font-extrabold text-gray-900 max-[359px]:text-xs">{{ item.label }}</span>
        <span class="mt-0.5 block text-xs font-semibold"
          :class="needsAttention(item.id) ? 'text-primary-700' : 'text-gray-600'">{{ item.summary }}</span>
      </span>
    </button>

    <dialog ref="dialog" aria-labelledby="journal-title" @close="onClose"
      class="m-auto w-[calc(100%-1.5rem)] max-w-2xl overflow-hidden rounded-3xl bg-[#fffcf7] text-gray-800 shadow-xl backdrop:bg-gray-950/50">
      <div class="flex max-h-[88dvh] flex-col" :class="{ 'max-sm:max-h-[95dvh]': section === 'shop' || section === 'decor' }">
        <div class="flex items-center justify-between px-5 pt-3 sm:px-7 sm:pt-5">
          <h2 id="journal-title" class="flex items-center gap-2 text-xl font-black">
            <UiIcon name="coffee" class="size-6 text-primary-600" />莊園手記
          </h2>
          <button type="button" aria-label="關閉莊園手記" autofocus class="grid size-11 place-items-center rounded-full hover:bg-gray-100"
            @click="dialog?.close()"><UiIcon name="close" /></button>
        </div>
        <div class="mx-4 mb-1 mt-3 grid grid-cols-4 rounded-2xl bg-gray-100 p-1 sm:mx-5 sm:grid-cols-8" role="group" aria-label="手記分類">
          <button v-for="item in sections" :key="item.id" type="button" :aria-pressed="section === item.id"
            class="min-h-11 rounded-xl text-sm font-bold max-[359px]:text-xs sm:text-[13px]"
            :class="section === item.id ? 'bg-white text-primary-700 shadow-card' : 'text-gray-600 hover:text-gray-900'"
            @click="switchSection(item.id)">{{ item.label }}</button>
        </div>
        <div ref="panel" class="overflow-y-auto overscroll-contain p-4 sm:px-7 sm:pb-7">
          <p v-if="error" role="alert" class="mb-3 text-sm text-red-800">{{ error }}</p>
          <template v-if="section === 'rewards'">
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#ffebca] p-4 sm:p-5">
              <div>
                <p class="text-sm font-bold text-gray-700">{{ showReceipt ? '領取成功' : '可領取的咖啡豆' }}</p>
                <p class="mt-1 flex items-center gap-2 text-3xl font-black text-primary-800" aria-live="polite">
                  <span v-if="showReceipt" class="text-xl text-accent-mint">已入帳 {{ credited.toLocaleString() }} 顆咖啡豆</span>
                  <template v-else><UiIcon name="bean" class="size-7" />{{ collection.available.toLocaleString() }} 顆</template>
                </p>
              </div>
              <button class="btn-primary px-4 text-sm sm:text-base" type="button" :disabled="busy || !collection.available"
                @click="emit('claim')">{{ collection.available ? '全部領取' : '暫無可領獎勵' }}</button>
            </div>
            <div class="mt-3 space-y-1 text-sm text-gray-700">
              <p class="font-bold">今日揪團獎勵名額已用 {{ collection.today || 0 }} / 3</p>
              <p>開團與參團合計每日 3 團，同一對夥伴每日 1 次，台灣時間午夜重置。達上限後仍可正常揪團。</p>
              <p v-if="collection.held" class="font-bold text-amber-800">有 {{ collection.held }} 團待審查，相關獎勵暫緩發放。</p>
              <p v-if="debt" class="font-bold text-red-700">尚有 {{ debt }} 顆待抵扣，將從後續收入沖抵。</p>
            </div>
            <BeanLedger :version="version" />
            <section class="mt-4 rounded-2xl border border-[#ebd8b3] bg-white p-3 sm:p-4" aria-label="主揪專屬獎勵">
              <div class="flex flex-wrap items-center justify-between gap-x-3">
                <h3 class="font-black">主揪信用與專屬獎勵</h3>
                <router-link class="inline-flex min-h-11 items-center text-sm font-bold text-primary-700" to="/matches/create">
                  開團賺 {{ hostBeans }} 顆 <UiIcon name="arrow" class="size-4" />
                </router-link>
              </div>
              <HostCredit :credit="collection.credit" />
              <p class="mt-2 text-sm font-semibold text-[#205b43]">{{ nextRank ? '再成功 ' + (nextRank.goal - collection.credit.successful) + ' 團成為' + nextRank.title : '已達最高主揪等級' }}</p>
              <div class="mt-3 grid grid-cols-4 gap-1.5">
                <div v-for="gift in hostGifts" :key="gift.id" class="rounded-xl px-0.5 py-2 text-center text-xs font-bold"
                  :class="decor.owned.includes(gift.id) ? 'bg-[#e4f4e5] text-[#166043]' : 'bg-[#fff5dc] text-[#79481b]'">
                  <svg viewBox="0 0 100 100" class="mx-auto w-12 max-w-full sm:w-16" aria-hidden="true">
                    <FarmOrnament :item="gift.id"/>
                  </svg>
                  <p>{{ decorCatalog[gift.id].name }}</p>
                  <p class="mt-1">{{ decor.owned.includes(gift.id) ? '已收藏' : collection.counts.verifiedHost >= gift.goal ? '可領取' : gift.goal + ' 團解鎖' }}</p>
                </div>
              </div>
              <p class="mt-3 text-xs leading-relaxed text-gray-600">有效開團每團共 {{ hostBeans }} 顆，參團每人 {{ guestBeans }} 顆。達標裝飾隨「全部領取」加入收藏，無法用豆子購買。</p>
              <button v-if="hostGifts.some(g => decor.owned.includes(g.id))" type="button" class="mt-2 min-h-11 w-full rounded-xl bg-green-50 text-sm font-bold text-accent-mint"
                @click="switchSection('decor')">擺放主揪限定裝飾</button>
            </section>
            <div class="mt-5 flex items-center justify-between gap-2">
              <h3 class="font-extrabold">獎勵明細</h3>
              <p class="text-sm text-gray-600">共完成 {{ collection.counts.host + collection.counts.guest }} 團</p>
            </div>
            <ul class="divide-y divide-gray-100">
              <li v-for="kind in rewardKinds" :key="kind" class="flex items-center justify-between gap-2 py-3">
                <div>
                  <p class="text-sm font-bold sm:text-base">{{ rewards[kind].name }}</p>
                  <p class="mt-0.5 text-xs text-gray-600 sm:text-sm">每次 {{ rewards[kind].beans }} 顆 · 累計 {{ collection.counts[kind] }} 次</p>
                </div>
                <span v-if="collection.pending[kind]" class="text-sm font-bold text-primary-700">
                  +{{ (collection.pending[kind] * rewards[kind].beans).toLocaleString() }} 顆
                </span>
                <span v-else class="text-sm text-gray-600">{{ collection.counts[kind] ? '已領取' : '尚未達成' }}</span>
              </li>
            </ul>
            <p class="mt-2 text-sm leading-relaxed text-gray-600">
              約定時間後，主揪與至少一位核准夥伴都確認見面才算有效開團。多人團主揪只計一次，參加者各自確認。舊團保留原獎勵，不列入主揪信用。新夥伴不分角色只算一次，互評每團最多加一次。
              爭議與異常團暫緩發獎，查證無效後取消信用並沖銷已領豆子。專屬裝飾依符合獎勵的有效主揪團數解鎖。
            </p>
            <div class="mt-4 flex flex-wrap gap-3">
              <router-link class="btn-secondary grow px-3 text-sm" to="/my-matches">我的揪團</router-link>
              <router-link class="btn-secondary grow px-3 text-sm" to="/matches">找下一團 <UiIcon name="arrow" class="size-4" /></router-link>
            </div>
          </template>

          <template v-else-if="section === 'achievements'">
            <div class="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <p class="font-bold text-accent-mint">已解鎖 {{ unlocked }} / {{ achievementIds.length }} 項</p>
              <p aria-live="polite">{{ collection.title ? '目前稱號 · ' + achievements[collection.title].name : '解鎖後可在自己的莊園展示稱號' }}</p>
            </div>
            <ul class="grid gap-3 sm:grid-cols-2">
              <li v-for="id in achievementIds" :key="id" class="flex flex-col rounded-2xl border p-4"
                :class="hasAchievement(collection, id) ? 'border-[#efc77d] bg-[#fff3d8]' : 'border-gray-200 bg-white'">
                <div class="flex items-center gap-2.5">
                  <span class="grid size-10 place-items-center rounded-full"
                    :class="hasAchievement(collection, id) ? 'bg-[#ffdc86] text-[#894014]' : 'bg-gray-100 text-gray-500'">
                    <UiIcon :name="achievements[id].icon" class="size-6" />
                  </span>
                  <h3 class="font-black">{{ achievements[id].name }}</h3>
                  <span v-if="hasAchievement(collection, id)" class="ml-auto text-xs font-bold text-accent-mint">已解鎖</span>
                </div>
                <p class="mb-3 mt-2 grow text-sm text-gray-600">{{ achievements[id].description }}</p>
                <button v-if="hasAchievement(collection, id)" type="button" class="min-h-11 rounded-xl text-sm font-bold"
                  :class="collection.title === id ? 'bg-accent-mint text-white' : 'bg-white text-primary-700'"
                  :disabled="busy" :aria-pressed="collection.title === id" @click="emit('equip', collection.title === id ? null : id)">
                  {{ collection.title === id ? '展示中 · 取下稱號' : '展示稱號' }}
                </button>
                <div v-else class="flex min-h-11 items-center gap-3">
                  <div class="h-2 grow overflow-hidden rounded-full bg-gray-100">
                    <div class="h-full rounded-full bg-accent-mint" :style="{ width: (100 * collection.progress[id] / achievements[id].goal) + '%' }" />
                  </div>
                  <span class="text-sm font-bold">{{ collection.progress[id] }} / {{ achievements[id].goal }}</span>
                </div>
              </li>
            </ul>
          </template>

          <template v-else-if="section === 'brands'">
            <p class="font-bold text-accent-mint">已收集 {{ discovered }} / {{ brandIds.length }} 個品牌</p>
            <p class="mb-4 mt-1 text-sm leading-relaxed text-gray-600">每完成一團品牌咖啡揪團，就能蓋一枚章。集滿 {{ stampGoal }} 枚，該品牌的咖啡杯會戴上金冠。</p>
            <ul class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
              <li v-for="id in brandIds" :key="id" class="rounded-2xl border bg-white px-2 py-3 text-center"
                :class="collection.stamps[id] >= stampGoal ? 'border-[#edbc60] bg-[#fff6df]' : 'border-gray-200'">
                <CoffeeCup class="mx-auto w-20 sm:w-24" :class="{ 'opacity-45 grayscale': !collection.stamps[id] }"
                  :sleeve="sleeves[id]" :gold="collection.stamps[id] >= stampGoal" />
                <h3 class="mt-1 font-extrabold">{{ coffeeBrands[id] }}</h3>
                <div aria-hidden="true" class="my-2 flex justify-center gap-1">
                  <UiIcon v-for="n in stampGoal" :key="n" name="bean" class="size-4"
                    :class="collection.stamps[id] >= n ? 'fill-primary-200 text-primary-700' : 'text-gray-300'" />
                </div>
                <p class="text-xs font-semibold text-gray-600 sm:text-sm">
                  {{ collection.stamps[id] >= stampGoal ? '金冠杯 · 共 ' + collection.stamps[id] + ' 團' : collection.stamps[id] ? collection.stamps[id] + ' / ' + stampGoal + ' 枚' : '尚未收集' }}
                </p>
              </li>
            </ul>
          </template>
          <FarmLeaderboard v-if="isOpen && section === 'board'" :starts-at="event.startsAt"
            @trees="switchSection('trees')" @close="dialog?.close()" />
          <FarmFestival v-if="isOpen && section === 'event'" :event="event" :now="now" :busy="busy" :credited="eventCredit"
            @claim="emit('eventClaim')" @close="dialog?.close()" @refresh="emit('harvest')" />
          <FarmShop v-if="isOpen && (section === 'shop' || section === 'decor')" :key="section"
            :inventory="section === 'decor'" :decor="decor" :beans="beans" :level="level" :busy="busy"
            @decorate="(action, item) => emit('decorate', action, item)" @shop="switchSection('shop')" @close="dialog?.close()" />
          <FriendTrees v-show="section === 'trees'" :visible="isOpen && section === 'trees'" :busy="busy"
            @summary="treeSummary = $event" @harvest="emit('harvest')" />
        </div>
      </div>
    </dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  achievementIds, achievements, brandIds, coffeeBrands, hasAchievement, rewards, rewardKinds, stampGoal, hostBeans, guestBeans,
  type AchievementId, type CoffeeBrand, type FarmCollection,
} from '../../../shared/farmCollection';
import CoffeeCup from './CoffeeCup.vue';
import FriendTrees from './FriendTrees.vue';
import FarmLeaderboard from './FarmLeaderboard.vue';
import FarmFestival from './FarmFestival.vue';
import FarmShop from './FarmShop.vue';
import { decorIds, decorCatalog, hostGifts, type DecorAction, type DecorId, type FarmDecor } from '../../../shared/farmDecor';
import { hostRanks } from '../../../shared/hostCredit';
import HostCredit from './HostCredit.vue';
import BeanLedger from './BeanLedger.vue';
import FarmOrnament from './FarmOrnament.vue';
import type { FarmEvent } from '../../../shared/farmEvents';
import UiIcon from './UiIcon.vue';

const props = defineProps<{
  collection: FarmCollection; busy: boolean; error: string; credited: number;
  version: number; debt: number;
  event: FarmEvent; now: number; eventCredit: number;
  decor: FarmDecor; beans: number; level: number;
}>();
const emit = defineEmits<{
  claim: []; equip: [title: AchievementId | null]; close: []; harvest: []; eventClaim: [];
  decorate: [action: DecorAction, item: DecorId];
}>();
const route = useRoute();
const router = useRouter();
const dialog = ref<HTMLDialogElement>();
const showReceipt = computed(() => props.credited > 0 && !props.collection.available);
const nextRank = computed(() => hostRanks.find(rank => rank.goal > props.collection.credit.successful));
const panel = ref<HTMLDivElement>();
type Section = 'rewards' | 'achievements' | 'brands' | 'trees' | 'board' | 'event' | 'shop' | 'decor';
const section = ref<Section>('rewards');
const isOpen = ref(false);
const treeSummary = ref({ label: '好友互動', attention: false });
function needsAttention(id: Section) {
  return (id === 'rewards' && props.collection.available > 0) || (id === 'trees' && treeSummary.value.attention)
    || (id === 'event' && props.event.available > 0);
}
const sleeves: Record<CoffeeBrand, string> = {
  '7-11': '#ed7132', familymart: '#4598be', hilife: '#508cca', okmart: '#e05363',
  pxmart: '#514ba5', simplemart: '#90ab37', starbucks: '#27815c',
};
const unlocked = computed(() => achievementIds.filter(id => hasAchievement(props.collection, id)).length);
const discovered = computed(() => brandIds.filter(id => props.collection.stamps[id] > 0).length);
const sections = computed(() => {
  const { available, title, counts } = props.collection;
  return [
    { id: 'rewards', label: '揪團獎勵', style: 'bg-primary-100 text-primary-700', icon: 'gift',
      summary: available ? available.toLocaleString() + ' 顆待領' : '完成 ' + (counts.host + counts.guest) + ' 團' },
    { id: 'achievements', label: '成就稱號', style: 'bg-[#fff0c8] text-[#975409]', icon: 'trophy',
      summary: title ? achievements[title].name : unlocked.value + ' / ' + achievementIds.length + ' 解鎖' },
    { id: 'brands', label: '咖啡圖鑑', style: 'bg-[#e2f2db] text-[#30633f]', icon: 'book',
      summary: discovered.value + ' / ' + brandIds.length + ' 品牌' },
    { id: 'trees', label: '雙人咖啡樹', style: 'bg-[#d9f3ed] text-[#146153]', icon: 'sprout',
      summary: treeSummary.value.label },
    { id: 'board', label: '莊園排行榜', style: 'bg-[#e5edff] text-[#385493]', icon: 'podium',
      summary: '本週 ' + props.event.challenges.find(c => c.id === 'crop')!.progress.toLocaleString() + ' 顆' },
    { id: 'event', label: '限時活動', style: 'bg-[#ffe4dc] text-[#ae401c]', icon: 'flag',
      summary: props.event.available ? props.event.available + ' 顆待領' : props.event.name },
    { id: 'shop', label: '咖啡豆商店', style: 'bg-[#f4e6ff] text-[#79429b]', icon: 'shop',
      summary: decorIds.filter(id => props.decor.owned.includes(id)).length + ' / ' + decorIds.length + ' 收藏' },
    { id: 'decor', label: '莊園裝飾', style: 'bg-[#fce6ec] text-[#a3395c]', icon: 'decor',
      summary: '擺放 ' + Object.keys(props.decor.placed).length + ' 件' },
  ] as const;
});

function switchSection(id: Section) {
  section.value = id;
  if (panel.value) panel.value.scrollTop = 0;
}
function open(id: Section) {
  switchSection(id);
  isOpen.value = true;
  dialog.value?.showModal();
}
function onClose() {
  isOpen.value = false;
  emit('close');
  if (sections.value.some(item => item.id === route.query.farm)) {
    void router.replace({ query: { ...route.query, farm: undefined, friend: undefined, share: undefined } });
  }
}
function openFromRoute() {
  const target = sections.value.find(item => item.id === route.query.farm);
  if (target) open(target.id);
}
onMounted(openFromRoute);
watch(() => route.query.farm, openFromRoute);
</script>

<style scoped>
.journal-grid > button + button { @apply border-l border-gray-200; }
@media (max-width: 1023px) {
  .journal-grid > button:nth-child(5) { border-left: 0; }
  .journal-grid > button:nth-child(n+5) { @apply mt-2; }
}
</style>
