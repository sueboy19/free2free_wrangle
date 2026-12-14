<template>
  <div v-if="deadline || condition || redemption || stock || terms?.purchase_channel || terms?.eligibility" class="space-y-1.5 text-sm">
    <span v-if="!hideChannel && terms?.purchase_channel" class="badge bg-stone-100 text-stone-800">{{ terms.purchase_channel }}</span>
    <p v-if="terms?.eligibility" class="font-medium leading-snug text-gray-800">{{ terms.eligibility }}</p>
    <div v-if="deadline" class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-3 py-2 text-sm font-bold"
      :class="deadline.expired ? 'bg-gray-100 text-gray-600' : deadline.reminder ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'">
      <span class="inline-flex items-center gap-1.5">
        <UiIcon name="clock" class="size-4" />
        <span>{{ deadlineLabel }} {{ deadline.text }}</span>
      </span>
      <span v-if="deadline.reminder" class="rounded-md px-2 py-0.5 text-xs text-white"
        :class="deadline.expired ? 'bg-gray-600' : 'bg-red-700'">{{ deadline.reminder }}</span>
    </div>
    <p v-else-if="condition" class="flex items-center gap-1.5 text-gray-600">
      <UiIcon name="clock" class="size-4" /><span>{{ condition }}</span>
    </p>
    <div v-if="redemption || stock" class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span v-if="redemption" class="font-bold text-gray-900">{{ redemption }}</span>
      <span v-if="stock" class="rounded bg-amber-50 px-2 py-1 font-bold text-amber-900">{{ stock }}</span>
    </div>
    <a v-if="url" :href="url" target="_blank" rel="noopener noreferrer" class="inline-block font-medium text-primary-700 underline underline-offset-4">查看 LINE 禮物商品頁</a>
    <a v-else-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer" class="inline-block font-medium text-primary-700 underline underline-offset-4">查看活動說明</a>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { promotionDeadline, promotionEnd, usePromotionClock } from '@/lib/promotionDeadline';
import { readPromotionMetadata } from '@/lib/recurringActivities';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ endsAt?: string | null; metadata?: string | null; showUnknown?: boolean; hideChannel?: boolean }>();
const terms = computed(() => readPromotionMetadata(props.metadata));
const deadlineLabel = computed(() => {
  if (terms.value?.purchase_channel !== 'Health GO') return '優惠有效期限';
  return terms.value.redemption_end_date ? '領券期限' : '活動公告至';
});
const sourceUrl = computed(() => {
  const link = terms.value?.source_url;
  if (link && /^https:\/\/(?:hievent\.hilife\.com\.tw\/HiShare\/Menu\/Product\/Detail\?prdid=|okapp\.ok-net\.com\.tw\/mailbox\/)\d+$/.test(link)) return link;
  return link && /^https:\/\/(?:www\.family\.com\.tw|nevent\.family\.com\.tw|www\.7-11\.com\.tw|www\.citycafe\.com\.tw|healthtoken\.hpa\.gov\.tw|cpok\.tw|supertaste\.tvbs\.com\.tw|www\.walkerland\.com\.tw|shop\.pxgo\.com\.tw|www\.nownews\.com|www\.findcoupon\.tw)\//.test(link) ? link : null;
});
const condition = computed(() => {
  if (terms.value?.purchase_condition === 'announcement') return '購買期限依通路公告';
  if (terms.value?.purchase_condition === 'undetermined') return '購買截止日未定';
  return props.showUnknown ? '來源未提供優惠期限' : '';
});
const redemption = computed(() => {
  const date = terms.value?.redemption_end_date;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) return '票券兌換至 ' + date.replace(/-/g, '/');
  const days = terms.value?.redemption_days;
  return days && Number.isInteger(days) && days > 0 ? `購買日起 ${days} 天內兌換` : '';
});
const stock = computed(() => {
  if (terms.value?.availability === 'sold_out') return '補貨中';
  if (terms.value?.availability === 'unavailable') return '暫時無法購買';
  return '';
});
const url = computed(() => {
  const link = terms.value?.purchase_url;
  return link && /^https:\/\/giftshop-tw\.line\.me\/products\/\d+$/.test(link) ? link : null;
});
const now = usePromotionClock();
const deadline = computed(() => {
  const end = promotionEnd(props.endsAt);
  return end === null ? null : promotionDeadline(end, now.value);
});
</script>
