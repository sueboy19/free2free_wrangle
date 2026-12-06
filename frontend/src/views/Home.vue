<template>
  <div class="min-h-screen">
    <Navigation />

    <!-- 主要內容 -->
    <main class="max-w-7xl mx-auto px-4 py-5 sm:px-6 sm:py-8 lg:px-8 page-enter-up">
      <section v-if="!authStore.isAuthenticated" aria-labelledby="home-title"
        class="mb-6 rounded-3xl border border-amber-200/70 bg-gradient-to-br from-amber-50 to-white p-6 sm:p-9">
        <h1 id="home-title" class="text-3xl font-bold leading-tight text-gray-950 sm:text-4xl">
          找個夥伴，一起喝咖啡
        </h1>
        <p class="mt-3 max-w-md text-sm leading-relaxed text-gray-700 sm:text-base">
          瀏覽便利商店咖啡優惠，選好一筆再登入開團。
        </p>
        <a href="#coffee-offers"
          class="mt-5 inline-flex min-h-11 items-center rounded-full bg-amber-800 px-5 text-sm font-semibold text-white hover:bg-amber-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800">
          看咖啡優惠
        </a>
      </section>
      <h1 v-else class="mb-5 text-2xl font-bold text-gray-900 sm:text-3xl">
        歡迎回來，<span class="text-gradient">{{ authStore.user?.name }}</span>！
      </h1>

      <section id="coffee-offers" aria-labelledby="coffee-offers-title"
        class="mb-8 scroll-mt-20 rounded-3xl border border-gray-200 bg-white p-4 shadow-soft sm:p-7">
        <h2 id="coffee-offers-title" class="mb-4 text-2xl font-bold text-gray-900">咖啡優惠</h2>

        <p v-if="promotionsLoading" class="text-gray-500" role="status">載入優惠中…</p>
        <div v-else-if="promotionsError" role="alert">
          <p class="text-red-600">{{ promotionsError }}</p>
          <button type="button" class="btn-secondary mt-2" @click="loadCoffeePromotions">重新載入優惠</button>
        </div>
        <p v-else-if="coffeePromotions.length === 0" class="text-gray-500">目前沒有有效的咖啡優惠。</p>
        <div v-else class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
          <article
            v-for="promo in visiblePromotions"
            :key="promo.id"
            :aria-labelledby="`offer-title-${promo.id}`"
            class="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-4 sm:p-5"
          >
            <div class="mb-2">
              <span
                class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium"
                :class="promo.store_brand === '7-11' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'"
              >
                {{ promo.store_brand === 'familymart' ? '全家' : promo.store_brand }}
              </span>
            </div>
            <h3 :id="`offer-title-${promo.id}`" class="mb-2 break-words text-base font-bold leading-snug text-gray-900">
              {{ promo.name }}
            </h3>
            <p class="mb-4 text-sm text-gray-600">
              <span v-if="promo.schedule" class="block">{{ promo.schedule }}</span>
              <span v-if="promo.deadline" class="block">有效期限 {{ promo.deadline }}</span>
              <span v-if="!promo.schedule && !promo.deadline">來源未提供優惠期限</span>
            </p>
            <router-link
              :to="`/matches/create?activity_id=${promo.id}`"
              :aria-describedby="`offer-title-${promo.id}`"
              class="mt-auto flex min-h-11 w-full items-center justify-center rounded-xl bg-amber-800 px-3 text-center text-sm font-semibold text-white hover:bg-amber-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800"
            >
              {{ authStore.isAuthenticated ? '用這個優惠開團' : '登入後用這個優惠開團' }}
            </router-link>
          </article>
        </div>
        <button v-if="visibleOffers < displayedPromotions.length" type="button" class="btn-secondary mt-5"
          @click="visibleOffers += 6">
          顯示更多優惠
        </button>
      </section>

      <!-- 已登入狀態 -->
      <div v-if="authStore.isAuthenticated">
        <!-- 快速操作 -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          <div class="card-elevated group">
            <div
              class="w-14 h-14 bg-gradient-to-br from-primary-400 to-primary-600 rounded-2xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform"
            >
              <svg class="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </div>
            <h3 class="text-xl font-bold text-gray-900 mb-2">瀏覽配對</h3>
            <p class="text-gray-500 mb-6">查看可參與的配對機會，找到志同道合的夥伴</p>
            <router-link to="/matches" class="btn-primary w-full text-center block">
              立即瀏覽
            </router-link>
          </div>

          <div class="card-elevated group">
            <div
              class="w-14 h-14 bg-gradient-to-br from-accent-coral to-accent-pink rounded-2xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform"
            >
              <svg class="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 4v16m8-8H4"
                />
              </svg>
            </div>
            <h3 class="text-xl font-bold text-gray-900 mb-2">創建配對</h3>
            <p class="text-gray-500 mb-6">發起一個新的配對活動，邀請他人一起參與</p>
            <router-link to="/matches/create" class="btn-accent w-full text-center block">
              創建配對
            </router-link>
          </div>

          <div class="card-elevated group">
            <div
              class="w-14 h-14 bg-gradient-to-br from-accent-mint to-teal-500 rounded-2xl flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform"
            >
              <svg class="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
                />
              </svg>
            </div>
            <h3 class="text-xl font-bold text-gray-900 mb-2">我的配對</h3>
            <p class="text-gray-500 mb-6">查看我參與的配對，管理我的活動記錄</p>
            <router-link to="/my-matches" class="btn-primary w-full text-center block">
              查看配對
            </router-link>
          </div>
        </div>

        <!-- 今日配對預覽 -->
        <div class="card-elevated">
          <div class="flex items-center justify-between mb-6">
            <div>
              <h3 class="text-2xl font-bold text-gray-900">今日推薦配對</h3>
              <p class="text-gray-500 mt-1">精選適合您的配對活動</p>
            </div>
            <router-link
              to="/matches"
              class="text-primary-600 hover:text-primary-700 font-medium flex items-center transition-colors"
            >
              查看全部
              <svg class="w-4 h-4 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 5l7 7-7 7"
                />
              </svg>
            </router-link>
          </div>

          <div v-if="matchesLoading" class="text-center py-12">
            <div class="spinner h-10 w-10 mx-auto"></div>
            <p class="text-gray-400 mt-4">載入中...</p>
          </div>

          <div v-else-if="featuredMatches.length === 0" class="text-center py-12">
            <div
              class="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4"
            >
              <svg
                class="w-8 h-8 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
                />
              </svg>
            </div>
            <p class="text-gray-500 text-lg">暫無可用的配對</p>
            <router-link to="/matches/create" class="btn-primary mt-4 inline-block">
              創建第一個配對
            </router-link>
          </div>

          <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div
              v-for="(match, index) in featuredMatches"
              :key="match.id"
              class="group bg-gray-50 rounded-2xl p-5 hover:bg-white hover:shadow-lg transition-all duration-300 border border-transparent hover:border-gray-100"
              :style="{ animationDelay: `${index * 100}ms` }"
            >
              <div class="flex items-start justify-between mb-3">
                <h4
                  class="font-bold text-gray-900 text-lg group-hover:text-primary-600 transition-colors"
                >
                  {{ match.activity?.title }}
                </h4>
                <span class="badge badge-primary">{{
                  match.status === 'open' ? '進行中' : '已結束'
                }}</span>
              </div>
              <p class="text-gray-500 text-sm mb-4 line-clamp-2">
                {{ match.activity?.description }}
              </p>
              <div class="space-y-2 text-sm text-gray-400 mb-4">
                <div class="flex items-center">
                  <svg
                    class="w-4 h-4 mr-2 text-primary-400"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                  {{ formatDate(match.match_time) }}
                </div>
                <div class="flex items-center">
                  <svg
                    class="w-4 h-4 mr-2 text-primary-400"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                    />
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2"
                      d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                  {{ match.activity?.location?.name }}
                </div>
              </div>
              <router-link
                :to="`/matches/${match.id}`"
                class="block w-full py-2.5 text-center text-sm font-semibold text-primary-600 bg-primary-50 rounded-xl hover:bg-primary-100 transition-colors"
              >
                查看詳情
              </router-link>
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue';
import { useAuthStore } from '@/stores/auth';
import type { Match } from '@/lib/matches';
import { format } from 'date-fns';
import { zhTW } from 'date-fns/locale';
import ApiService, { type CoffeePromotion } from '@/services/api';
import Navigation from '@/components/Navigation.vue';

const authStore = useAuthStore();
const featuredMatches = ref<Match[]>([]);
const matchesLoading = ref(false);

// 咖啡促銷
const coffeePromotions = ref<CoffeePromotion[]>([]);
const promotionsLoading = ref(true);
const promotionsError = ref('');
const visibleOffers = ref(6);

interface PromotionMetadata {
  product_name?: unknown;
  source?: unknown;
  deal_type?: unknown;
}
function readPromotionMetadata(metadata: string | null): PromotionMetadata | null {
  try {
    return metadata ? JSON.parse(metadata) : null;
  } catch {
    return null;
  }
}

const promotionDateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const monthlyPattern = /每月\s*([1-9]|[12]\d|3[01])\s*[號号日]/u;

function normalizedText(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

function promotionStart(promo: CoffeePromotion): number {
  const start = Date.parse(promo.promotion_starts_at ?? '');
  return Number.isFinite(start) ? start : Number.NEGATIVE_INFINITY;
}

interface DisplayedPromotion extends CoffeePromotion {
  name: string;
  schedule: string | null;
  deadline: string | null;
}

const displayedPromotions = computed(() => {
  const cards = new Map<string, DisplayedPromotion>();
  for (const promo of coffeePromotions.value) {
    const metadata = readPromotionMetadata(promo.metadata);
    const name = typeof metadata?.product_name === 'string' && metadata.product_name
      ? metadata.product_name
      : promo.title;
    const recurring = metadata?.source === 'recurring';
    const normalizedName = normalizedText(name);
    const monthlyDay = recurring ? normalizedName.match(monthlyPattern)?.[1] : undefined;
    const dealType = typeof metadata?.deal_type === 'string' ? normalizedText(metadata.deal_type) : '';
    const key = recurring
      ? JSON.stringify([promo.store_brand, normalizedName.replace(monthlyPattern, '每月$1號'), dealType])
      : String(promo.id);

    const existing = cards.get(key);
    if (existing) {
      const start = promotionStart(promo);
      const existingStart = promotionStart(existing);
      if (start < existingStart || (start === existingStart && promo.id <= existing.id)) continue;
    }

    const end = promo.promotion_ends_at ? Date.parse(promo.promotion_ends_at) : NaN;
    cards.set(key, {
      ...promo,
      name,
      schedule: monthlyDay ? `每月 ${monthlyDay} 號` : null,
      deadline: Number.isFinite(end) ? promotionDateFormat.format(end - 1) : null,
    });
  }
  return Array.from(cards.values());
});
const visiblePromotions = computed(() => displayedPromotions.value.slice(0, visibleOffers.value));

const loadCoffeePromotions = async () => {
  promotionsLoading.value = true;
  promotionsError.value = '';
  try {
    const { data } = await ApiService.getCoffeePromotions();
    coffeePromotions.value = data.data;
  } catch (error) {
    promotionsError.value = error instanceof Error ? error.message : '載入咖啡優惠失敗';
  } finally {
    promotionsLoading.value = false;
  }
};

// 格式化日期
const formatDate = (date: string | number) => {
  if (!date) return '未設定';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '未設定';
  return format(d, 'MM月dd日 HH:mm', { locale: zhTW });
};

onMounted(async () => {
  void loadCoffeePromotions();
  if (authStore.isAuthenticated) {
    matchesLoading.value = true;
    try {
      const { data } = await ApiService.getMatches({ limit: 6 });
      featuredMatches.value = data.data;
    } catch (error) {
      console.error('載入推薦配對失敗:', error);
    } finally {
      matchesLoading.value = false;
    }
  }
});
</script>
