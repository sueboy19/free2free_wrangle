<template>
  <section id="coffee-offers" aria-labelledby="coffee-offers-title" class="scroll-mt-24">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
      <h2 id="coffee-offers-title" class="flex items-center gap-2 text-[22px] font-black tracking-wide sm:gap-2.5 sm:text-[28px]">
        <UiIcon name="coffee" class="size-6 text-primary-600 sm:size-8" />咖啡優惠
      </h2>
      <div v-if="brands.length > 1" class="flex flex-wrap gap-1.5 sm:gap-2" role="group" aria-label="篩選優惠品牌">
        <button v-for="brand in ['', ...brands]" :key="brand" type="button" :aria-pressed="selectedBrand === brand"
          class="min-h-11 max-w-full break-words rounded-full border px-2.5 text-sm font-bold transition-colors sm:px-4"
          :class="selectedBrand === brand ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'"
          @click="selectBrand(brand)">
          {{ brand ? brandName(brand) : '全部' }}
        </button>
      </div>
    </div>

    <div v-if="loading" role="status" class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      <span class="sr-only">載入優惠中…</span>
      <div v-for="n in 3" :key="n" class="card h-56 motion-safe:animate-pulse"
        :class="{ 'hidden sm:block': n === 2, 'hidden lg:block': n === 3 }" aria-hidden="true">
        <div class="h-6 w-20 rounded-full bg-gray-100"></div>
        <div class="my-5 h-6 w-3/4 rounded-lg bg-gray-100"></div>
        <div class="h-4 w-1/2 rounded-lg bg-gray-100"></div>
        <div class="mt-8 h-11 rounded-xl bg-gray-100"></div>
      </div>
    </div>
    <div v-else-if="error || !offers.length" :role="error ? 'alert' : 'status'"
      class="card flex flex-col items-center justify-center gap-4 text-center sm:flex-row sm:gap-7 sm:py-8 sm:text-left">
      <img src="/offers-deals.webp" width="1200" height="900" alt="" class="w-40 max-w-[40%] shrink-0 rounded-2xl sm:w-52" />
      <div>
        <p class="text-lg font-bold text-gray-900">{{ error ? '暫時無法載入咖啡優惠' : '目前沒有有效的咖啡優惠。' }}</p>
        <p class="mt-1.5 text-sm text-gray-600">{{ error || '先看看附近有哪些揪團吧！' }}</p>
      </div>
      <button v-if="error" type="button" class="btn-secondary rounded-full text-sm" @click="loadOffers">
        <UiIcon name="refresh" class="size-4" />重新載入優惠
      </button>
      <router-link v-else to="/matches" class="btn-secondary rounded-full text-sm">查看揪團 <UiIcon name="arrow" /></router-link>
    </div>
    <template v-else>
      <p role="status" class="sr-only">{{ filteredOffers.length }} 筆優惠，已顯示 {{ visibleOffers.length }} 筆</p>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
        <article v-for="offer in visibleOffers" :key="offer.id" :aria-labelledby="`offer-title-${offer.id}`"
          class="card flex flex-col transition-shadow hover:shadow-card-hover">
          <div class="flex flex-1 justify-between gap-2">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="badge" :class="brandStyle(offer.store_brand)">{{ brandName(offer.store_brand) }}</span>
                <span v-if="offer.channel" class="badge bg-stone-100 text-stone-800">{{ offer.channel }}</span>
              </div>
              <h3 :id="`offer-title-${offer.id}`" class="mt-3 text-lg font-extrabold leading-snug lg:text-xl">{{ offer.name }}</h3>
              <p v-if="offer.deal" class="mt-1.5 font-bold text-primary-600">{{ offer.deal }}</p>
            </div>
            <CoffeeCup class="w-[28%] max-w-24 shrink-0 self-start" :iced="/冰|冷|iced|cold/i.test(offer.name)"
              :black="/美式|黑咖啡|americano/i.test(offer.name)" />
          </div>
          <div class="my-4 space-y-2">
            <p v-if="offer.schedule" class="flex items-center gap-2 text-sm text-gray-600">
              <UiIcon name="clock" class="size-4" />
              <span>{{ offer.schedule }}</span>
            </p>
            <PromotionDeadline :ends-at="offer.promotion_ends_at" :metadata="offer.metadata" :show-unknown="!offer.schedule" hide-channel />
          </div>
          <router-link :to="`/matches/create?activity_id=${offer.id}`" :aria-describedby="`offer-title-${offer.id}`"
            class="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-50 px-3 py-2 text-sm font-bold text-primary-700 transition-colors hover:bg-primary-100">
            {{ authStore.isAuthenticated ? '用這個優惠揪團' : '登入後用這個優惠揪團' }}<UiIcon name="arrow" class="size-4" />
          </router-link>
        </article>
      </div>
      <div v-if="limit < filteredOffers.length" class="mt-6 text-center">
        <button type="button" class="btn-secondary rounded-full" @click="limit += pageSize">
          顯示更多優惠 <UiIcon name="down" />
        </button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { sortByPromotionValue } from '@/lib/promotionOrder';
import { promotionEnd, usePromotionClock } from '@/lib/promotionDeadline';
import PromotionDeadline from './PromotionDeadline.vue';
import { groupRecurringActivities, readPromotionMetadata } from '@/lib/recurringActivities';
import { isActivityBrand, activityBrandLabels } from '../../../shared/meetingStoreBrands';
import ApiService, { type CoffeePromotion } from '@/services/api';
import UiIcon from './UiIcon.vue';
import CoffeeCup from './CoffeeCup.vue';

const authStore = useAuthStore();
const promotions = ref<CoffeePromotion[]>([]);
const loading = ref(true);
const error = ref('');
const selectedBrand = ref('');
const pageSize = 6;
const limit = ref(pageSize);

function brandName(brand: string) {
  if (isActivityBrand(brand)) return activityBrandLabels[brand];
  return brand === 'starbucks' ? '星巴克' : brand;
}

function brandStyle(brand: string) {
  if (brand === '7-11') return 'bg-orange-100 text-orange-900';
  if (brand === 'familymart') return 'bg-sky-100 text-sky-900';
  if (brand === 'hilife') return 'bg-cyan-100 text-cyan-900';
  if (brand === 'okmart') return 'bg-red-100 text-red-900';
  if (brand === 'pxmart') return 'bg-blue-100 text-blue-900';
  if (brand === 'simplemart') return 'bg-rose-100 text-rose-900';
  return 'bg-emerald-100 text-emerald-900';
}

const now = usePromotionClock();
const rankedOffers = computed(() => {
  const { items } = groupRecurringActivities(promotions.value);
  return sortByPromotionValue(items, ({ activity }) => activity).map(({ activity, name, monthlyDay }) => {
    const metadata = readPromotionMetadata(activity.metadata);
    const dealType = metadata?.deal_type;
    const deal = typeof dealType === 'string' ? dealType.trim() : '';
    return {
      ...activity,
      name,
      channel: metadata?.purchase_channel,
      deal: name.includes(deal) ? '' : deal,
      schedule: monthlyDay ? `每月 ${monthlyDay} 號` : null,
      end: promotionEnd(activity.promotion_ends_at),
    };
  });
});

const offers = computed(() => rankedOffers.value.filter(offer => offer.end === null || offer.end > now.value));
const brands = computed(() => [...new Set(offers.value.map(offer => offer.store_brand).filter(Boolean))].sort());
const filteredOffers = computed(() => selectedBrand.value
  ? offers.value.filter(offer => offer.store_brand === selectedBrand.value)
  : offers.value);
const visibleOffers = computed(() => filteredOffers.value.slice(0, limit.value));

watch(brands, available => {
  if (selectedBrand.value && !available.includes(selectedBrand.value)) selectBrand('');
});

function selectBrand(brand: string) {
  if (selectedBrand.value === brand) return;
  selectedBrand.value = brand;
  limit.value = pageSize;
}

async function loadOffers() {
  loading.value = true;
  error.value = '';
  try {
    const { data } = await ApiService.getCoffeePromotions();
    promotions.value = data.data;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '請稍後再試';
  } finally {
    loading.value = false;
  }
}

onMounted(loadOffers);
</script>
