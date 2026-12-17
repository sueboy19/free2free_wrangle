<template>
  <div>
    <Navigation />
    <main class="page-width pb-16 pt-4 sm:pt-7">
      <template v-if="authStore.isAuthenticated">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 class="min-w-0 text-xl font-black sm:text-2xl lg:text-[28px]">
            歡迎回來，<span class="text-primary-600">{{ authStore.user?.name }}</span>
          </h1>
          <div class="flex gap-2 text-sm sm:text-base">
            <router-link to="/matches/create" class="btn-primary rounded-full px-4 py-2 sm:px-5">
              <UiIcon name="plus" />發起揪團
            </router-link>
            <router-link to="/matches" class="btn-secondary rounded-full px-4 py-2 sm:px-5">
              <UiIcon name="users" />瀏覽揪團
            </router-link>
          </div>
        </div>
        <CoffeeFarm :key="authStore.user?.id" />
      </template>
      <section v-else class="hero" aria-labelledby="home-title">
        <div class="hero-copy">
          <h1 id="home-title" class="headline">
            找個夥伴，<br />
            <span class="relative text-[#db4c10]">一起喝咖啡<svg viewBox="0 0 56 52" aria-hidden="true"
              class="absolute -right-[.82em] top-0 w-[.76em]" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="6">
              <path d="m7 22 7-16m6 26 19-14m-13 27 23-1" />
            </svg></span>
          </h1>
          <p class="mt-4 text-sm font-medium leading-relaxed text-gray-700 sm:text-base lg:mt-5 lg:text-lg">
            超商、超市咖啡優惠，揪人一起喝更划算。
          </p>
          <div class="hero-actions">
            <a href="#coffee-offers" class="btn-primary">
              <UiIcon name="ticket" class="-rotate-12" />看咖啡優惠
            </a>
            <router-link to="/matches" class="btn-secondary">
              <UiIcon name="users" />瀏覽揪團
            </router-link>
          </div>
        </div>
        <img src="/kv-friends.webp" width="1102" height="1344" alt="" fetchpriority="high" class="hero-art" />
      </section>

      <MatchGuide v-if="!authStore.isAuthenticated" />
      <CoffeeOffers class="mt-8 sm:mt-10" />

      <section v-if="!authStore.isAuthenticated" class="poster mt-12" aria-labelledby="poster-heading">
        <a href="/poster.webp" target="_blank" rel="noopener" class="poster-art">
          <img src="/poster.webp" width="1080" height="1350" loading="lazy" alt="Free2Free 揪團海報：買一送一揪團，掃碼揪團" />
        </a>
        <div class="poster-copy">
          <h2 id="poster-heading" class="headline">買一送一，<br />揪團喝</h2>
          <p>超商、超市咖啡優惠，揪人一起喝更划算。</p>
          <div class="hero-actions">
            <a href="#coffee-offers" class="btn-primary">
              <UiIcon name="ticket" class="-rotate-12" />看咖啡優惠
            </a>
            <router-link to="/matches" class="btn-secondary">
              <UiIcon name="users" />瀏覽揪團
            </router-link>
          </div>
        </div>
      </section>

      <section v-if="authStore.isAuthenticated" class="mt-12" aria-labelledby="featured-heading">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-2">
          <h2 id="featured-heading" class="flex items-center gap-2 text-2xl font-extrabold">
            <UiIcon name="users" class="size-7 text-primary-600" />推薦揪團
          </h2>
          <router-link to="/matches" class="inline-flex min-h-11 items-center gap-2 font-bold text-primary-700">
            查看全部 <UiIcon name="arrow" />
          </router-link>
        </div>
        <div v-if="loading" class="flex justify-center gap-3 py-10" role="status">
          <div class="spinner size-6"></div>載入揪團中…
        </div>
        <div v-else-if="error" class="card text-center" role="alert">
          <p class="mb-3">{{ error }}</p>
          <button class="btn-secondary" @click="loadMatches"><UiIcon name="refresh" />重試</button>
        </div>
        <div v-else-if="!featuredMatches.length" class="card text-center">
          <p class="mb-4 text-gray-600">暫無可用的揪團</p>
          <router-link to="/matches/create" class="btn-secondary">發起第一個揪團</router-link>
        </div>
        <div v-else class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <article v-for="match in featuredMatches" :key="match.id" class="card flex flex-col">
            <div class="mb-3 flex items-start justify-between gap-2">
              <h3 class="text-lg font-bold">{{ match.activity?.title || '未知活動' }}</h3>
              <span class="badge shrink-0" :class="match.is_full ? 'badge-warning' : 'badge-success'">
                {{ match.is_full ? '已額滿' : '進行中' }}
              </span>
            </div>
            <p class="mb-4 line-clamp-2 text-sm text-gray-600">{{ match.activity?.description }}</p>
            <div class="mt-auto space-y-2 text-sm text-gray-600">
              <p class="flex items-center gap-2"><UiIcon name="clock" />{{ formatMatchTime(match.match_time) }}</p>
              <HostCredit :credit="match.host_credit" />
              <p class="flex items-center gap-2">
                <UiIcon name="pin" />{{ match.activity?.location?.name || formatMeetingRegion(match.meeting_city, match.meeting_district) }}
              </p>
            </div>
            <router-link :to="`/matches/${match.id}`" class="btn-secondary mt-5 text-sm">查看詳情</router-link>
          </article>
        </div>
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import HostCredit from '@/components/HostCredit.vue';
import { useAuthStore } from '@/stores/auth';
import { formatMatchTime, formatMeetingRegion, type Match } from '@/lib/matches';
import ApiService from '@/services/api';
import Navigation from '@/components/Navigation.vue';
import UiIcon from '@/components/UiIcon.vue';
import MatchGuide from '@/components/MatchGuide.vue';
import CoffeeOffers from '@/components/CoffeeOffers.vue';
import CoffeeFarm from '@/components/CoffeeFarm.vue';

const authStore = useAuthStore();
const featuredMatches = ref<Match[]>([]);
const loading = ref(true);
const error = ref('');

async function loadMatches() {
  loading.value = true;
  error.value = '';
  try {
    const { data } = await ApiService.getMatches({ limit: 6, exclude_unpublished_activity: true });
    featuredMatches.value = data.data;
  } catch (err) {
    error.value = err instanceof Error ? err.message : '載入推薦揪團失敗';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  if (authStore.isAuthenticated) void loadMatches();
});
</script>

<style scoped>
.hero {
  @apply relative isolate flex flex-col overflow-hidden rounded-[24px] bg-[#feeed4] md:justify-center lg:rounded-[32px];
}

.hero-copy {
  @apply relative z-10 px-2 pb-2 pt-7 text-center md:px-[5.5%] md:py-9 md:text-left;
}

.headline {
  @apply text-[clamp(2.35rem,10vw,3.25rem)] font-black leading-[1.17] tracking-[.015em] md:text-[clamp(2.8rem,5vw,4rem)];
}

.hero-actions {
  @apply mt-5 flex flex-wrap justify-center gap-2.5 md:justify-start lg:mt-7 lg:gap-4;
}

.hero-actions > a {
  @apply rounded-full px-4 text-sm sm:px-6 sm:text-base lg:min-h-[52px] lg:px-7;
}

.hero-actions .btn-secondary {
  @apply border-[#bda587] bg-[#fffaf1] hover:bg-white;
}

.hero-art {
  @apply pointer-events-none mt-4 h-[290px] w-[112%] max-w-none self-center object-cover object-[64%_18%] md:absolute md:bottom-[-22%] md:right-0 md:mt-0 md:h-[138%] md:w-auto;
  mask-image: linear-gradient(to right, transparent, black 12%, black 88%, transparent);
}

@media (min-width: 768px) {
  .hero { min-height: clamp(320px, 31vw, 388px); }
  .hero-art {
    mask-image: linear-gradient(to right, transparent, black 22%);
  }
}

.poster {
  @apply grid items-center gap-6 rounded-[24px] bg-[#feeed4] p-5 sm:p-8 md:grid-cols-[minmax(0,320px)_1fr] md:gap-10 lg:rounded-[32px] lg:px-12;
}

.poster-art {
  @apply block justify-self-center overflow-hidden rounded-2xl shadow-soft transition-transform duration-200 hover:-translate-y-1;
}

.poster-copy .headline {
  @apply text-[clamp(2rem,8vw,2.8rem)];
}

.poster-copy p {
  @apply mt-3 text-sm font-medium leading-relaxed text-gray-700 sm:text-base lg:mt-4;
}

@media (max-width: 359px) {
  .hero-actions > a { @apply gap-1 px-3; }
}
</style>
