<template>
  <div class="min-h-screen">
    <!-- 導航列 -->
    <Navigation />

    <!-- 主要內容 -->
    <main class="max-w-3xl mx-auto py-8 px-4 sm:px-6 lg:px-8 page-enter-up">
      <!-- 頁面標題 -->
      <div class="mb-6">
        <h1 class="mb-2 text-2xl font-black sm:text-3xl">發起揪團</h1>
        <p class="text-sm text-gray-600 sm:text-base">選好活動，再約定見面的時間和地點。</p>
        <p class="mt-2 text-sm font-bold text-accent-mint">見面後雙方確認，主揪每團得 {{ hostBeans }} 顆咖啡豆，首次主揪另加 {{ rewards.firstHost.beans }} 顆。</p>
        <p v-if="treePartner" class="mt-2 text-sm font-semibold text-accent-mint">
          這是公開揪團。建立後會回到雙人咖啡樹，確認後才會送出好友邀約。
        </p>
      </div>

      <!-- 創建表單 -->
      <div class="card-elevated">
        <form @submit.prevent="createMatch">
          <!-- 活動選擇 -->
          <div class="mb-6">
            <label for="match-activity" class="label">選擇活動 *</label>
            <div v-if="isLoading" class="text-center py-4">
              <div
                class="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-600 mx-auto"
              ></div>
              <p class="text-gray-500 mt-2">載入活動中...</p>
            </div>
            <div v-else-if="!isLoading && activities.length === 0" class="text-center py-4">
              <p class="text-gray-500">暫無可用的活動</p>
              <router-link to="/" class="text-primary-600 hover:text-primary-500"
                >返回首頁</router-link
              >
            </div>
            <div v-else>
              <select id="match-activity" v-model="formData.activity_id" class="input activity-select" required name="activity">
                <option value="">請選擇活動</option>
                <optgroup v-for="group in activityGroups" :key="group.brand" :label="group.label" :data-brand="group.brand">
                  <legend>{{ group.label }}</legend>
                  <option v-for="activity in group.activities" :key="activity.id" :value="String(activity.id)">
                    <span class="activity-option-label">
                      <strong class="activity-option-name"><span v-for="(part, index) in activity.nameParts" :key="index" :class="part.style">{{ part.text }}</span></strong>
                      <span v-if="activity.offer" class="activity-option-offer"> · {{ activity.offer }}</span>
                      <span class="activity-option-location"> · {{ activity.location }}</span>
                    </span>
                  </option>
                </optgroup>
              </select>
              <PromotionDeadline v-if="selectedActivity" :ends-at="selectedActivity.promotion_ends_at" :metadata="selectedActivity.metadata" class="mt-3" />
              <p class="text-sm text-gray-500 mt-1">如果沒有適合的活動，請先聯繫管理員創建。</p>
            </div>
          </div>

          <fieldset v-if="selectedActivity" class="mb-6 min-w-0 space-y-3">
            <legend class="label">{{ selectedActivity.store_brand ? '確認見面門市' : '見面地區' }}</legend>
            <div class="grid grid-cols-2 gap-3">
              <MeetingRegionFields v-model:city="formData.meeting_city" v-model:district="formData.meeting_district" required />
            </div>
            <template v-if="selectedActivity.store_brand">
              <MeetingStorePicker
                v-if="isMeetingStoreBrand(selectedActivity.store_brand)
                  && formData.meeting_city && formData.meeting_district"
                :key="'catalog-' + storeContext"
                :brand="selectedActivity.store_brand" :city="formData.meeting_city" :district="formData.meeting_district"
                catalog
                @select="useMeetingStore" />
              <MeetingStorePicker v-if="formData.meeting_city && formData.meeting_district"
                :key="storeContext"
                :brand="selectedActivity.store_brand" :city="formData.meeting_city" :district="formData.meeting_district"
                @select="useMeetingStore" />
              <label class="block">
                <span class="label">門市名稱 *</span>
                <input v-model.trim="formData.meeting_name" class="input" maxlength="100" required />
              </label>
              <label class="block">
                <span class="label">門市地址 *</span>
                <input v-model.trim="formData.meeting_address" class="input" maxlength="200" required />
              </label>
            </template>
          </fieldset>

          <!-- 揪團時間 -->
          <div class="mb-6">
            <label for="match-time" class="label">揪團時間 *</label>
            <input
              v-model="formData.match_time"
              id="match-time"
              type="datetime-local"
              class="input"
              required
              :min="minDateTime"
            />
            <p class="text-sm text-gray-500 mt-1">請選擇未來的時間點</p>
          </div>

          <!-- 預覽 -->
          <div v-if="selectedActivity" class="mb-6 rounded-xl border border-primary-100 bg-primary-50 p-4">
            <h3 class="font-semibold text-gray-900 mb-2">揪團預覽</h3>
            <div class="space-y-2 text-sm">
              <p>
                <span class="mr-2 font-medium">活動：</span>
                <span v-if="selectedActivity.store_brand" class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium mr-2"
                  :class="selectedActivity.store_brand === '7-11' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'"
                >
                  {{ isActivityBrand(selectedActivity.store_brand) ? activityBrandLabels[selectedActivity.store_brand] : selectedActivity.store_brand }}
                </span>
                {{ selectedActivity.title }}
              </p>
              <p>
                <span class="font-medium">見面地區：</span>{{ formatMeetingRegion(formData.meeting_city, formData.meeting_district) }}
              </p>
              <p>
                <span class="font-medium">地點：</span>{{ meetingName || '未設定' }}
              </p>
              <p>
                <span class="font-medium">地址：</span>{{ meetingAddress || '未設定' }}
              </p>
              <p>
                <span class="font-medium">時間：</span>{{ meetingTime || '未設定' }}
              </p>
              <p>
                <span class="font-medium">目標人數：</span>{{ selectedActivity.target_count }}人
              </p>
              <p>
                <span class="font-medium">描述：</span>{{ selectedActivity.description || '無' }}
              </p>
            </div>
          </div>

          <!-- 錯誤訊息 -->
          <transition
            enter-active-class="transition duration-200 ease-out"
            enter-from-class="transform -translate-y-2 opacity-0"
            enter-to-class="transform translate-y-0 opacity-100"
            leave-active-class="transition duration-150 ease-in"
            leave-from-class="transform translate-y-0 opacity-100"
            leave-to-class="transform -translate-y-2 opacity-0"
          >
            <div
              v-if="errorMessage"
              class="mb-6 p-4 bg-red-50 border border-red-100 text-red-600 rounded-xl flex items-center"
            >
              <svg
                class="w-5 h-5 mr-3 flex-shrink-0"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              {{ errorMessage }}
            </div>
          </transition>

          <!-- 提交按鈕 -->
          <div class="flex space-x-4 pt-4">
            <button type="submit" :disabled="isSubmitting || isLoading || !selectedActivity" class="btn-accent flex-1 px-3 py-3 sm:text-lg">
              {{ isSubmitting ? '發起中...' : '發起揪團' }}
            </button>
            <router-link to="/matches" class="btn-secondary flex-1 px-3 py-3 sm:text-lg">
              取消
            </router-link>
          </div>
        </form>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { hostBeans, rewards } from '../../../shared/farmCollection';
import { useRouter, useRoute } from 'vue-router';
import { format } from 'date-fns';
import { formatMeetingRegion, type MeetingStore } from '@/lib/matches';
import { splitActivityProductName } from '@/lib/activityProductKeywords';
import { sortByPromotionValue } from '@/lib/promotionOrder';
import { groupRecurringActivities, readPromotionMetadata } from '@/lib/recurringActivities';
import ApiService, { type Activity } from '@/services/api';
import { useToast } from 'vue-toastification';
import Navigation from '@/components/Navigation.vue';
import PromotionDeadline from '@/components/PromotionDeadline.vue';
import MeetingRegionFields from '@/components/MeetingRegionFields.vue';
import MeetingStorePicker from '@/components/MeetingStorePicker.vue';
import { isActivityBrand, activityBrandLabels, isMeetingStoreBrand } from '../../../shared/meetingStoreBrands';

const router = useRouter();
const route = useRoute();
const treePartner = computed(() => typeof route.query.tree_partner === 'string' && /^[1-9]\d*$/.test(route.query.tree_partner)
  ? route.query.tree_partner : undefined);
const toast = useToast();

const activities = ref<Activity[]>([]);
type ActivityOption = { id: number; nameParts: { text: string; style?: string }[]; offer: string; location: string };
const activityGroups = computed(() => {
  const groups = new Map(Object.entries({ ...activityBrandLabels, other: '其他活動' })
    .map(([brand, label]) => [brand, { brand, label, activities: [] as ActivityOption[] }]));

  for (const activity of sortByPromotionValue(activities.value, (activity) => activity)) {
    const brand = activity.store_brand;
    const key = isActivityBrand(brand) ? brand : 'other';
    const brandPrefix = `[${key}] `;
    const title = key !== 'other' && activity.title.startsWith(brandPrefix)
      ? activity.title.slice(brandPrefix.length)
      : activity.title;
    const bundle = brand ? title.match(/^(.+?)\s*(\d+\s*杯\s*送\s*\d+\s*杯)$/u) : null;
    const metadata = readPromotionMetadata(activity.metadata);
    const dealType = metadata?.deal_type;
    const deal = typeof dealType === 'string' ? dealType.trim() : '';
    const offer = [...new Set([bundle?.[2], deal, metadata?.purchase_channel].filter(Boolean))].join(' · ');
    const name = bundle?.[1] || title;
    groups.get(key)?.activities.push({
      id: activity.id,
      nameParts: brand ? splitActivityProductName(name) : [{ text: name }],
      offer,
      location: isActivityBrand(key) && !isMeetingStoreBrand(key) ? activityBrandLabels[key] + '門市' : activity.location_name || '未知地點',
    });
  }

  return [...groups.values()].filter((group) => group.activities.length > 0);
});
const isLoading = ref(false);
const isSubmitting = ref(false);
const errorMessage = ref('');

const formData = ref({
  activity_id: '',
  match_time: '',
  meeting_city: '',
  meeting_district: '',
  meeting_name: '',
  meeting_address: '',
});

// 最小可選擇的時間
const minDateTime = format(new Date(Math.ceil(Date.now() / 60000) * 60000), "yyyy-MM-dd'T'HH:mm");

// 選中的活動
const selectedActivity = computed(() => {
  if (!Array.isArray(activities.value)) return null;
  return (
    activities.value.find((activity) => activity.id === parseInt(formData.value.activity_id)) ||
    null
  );
});

const storeContext = computed(() => JSON.stringify([
  selectedActivity.value?.store_brand,
  formData.value.meeting_city,
  formData.value.meeting_district,
]));
let selectedStore: MeetingStore | undefined;

function useMeetingStore(store: MeetingStore) {
  selectedStore = store;
  formData.value.meeting_name = store.name;
  formData.value.meeting_address = store.address;
}

watch(storeContext, () => {
  if (!selectedStore) return;
  if (formData.value.meeting_name === selectedStore.name) formData.value.meeting_name = '';
  if (formData.value.meeting_address === selectedStore.address) formData.value.meeting_address = '';
  selectedStore = undefined;
});

const meetingName = computed(() => selectedActivity.value?.store_brand
  ? formData.value.meeting_name : selectedActivity.value?.location_name);
const meetingAddress = computed(() => selectedActivity.value?.store_brand
  ? formData.value.meeting_address : selectedActivity.value?.location_address);
const meetingTime = computed(() => formData.value.match_time.replace('T', ' '));

// 載入活動列表
const loadActivities = async () => {
  try {
    isLoading.value = true;
    const response = await ApiService.getActivities(true);
    const list = Array.isArray(response.data?.data) ? response.data.data : [];
    const grouped = groupRecurringActivities(list);
    activities.value = grouped.items.map(({ activity }) => activity);

    const preselectedId = route.query.activity_id;
    if (typeof preselectedId === 'string') {
      const preselected = grouped.findById(preselectedId);
      if (preselected) {
        formData.value.activity_id = String(preselected.id);
      } else {
        errorMessage.value = '這項優惠目前無法發起揪團，請選擇其他活動。';
      }
    }
  } catch (error) {
    console.error('載入活動失敗:', error);
    toast.error('載入活動失敗');
    activities.value = [];
  } finally {
    isLoading.value = false;
  }
};

// 發起揪團
const createMatch = async () => {
  if (isSubmitting.value) return;

  try {
    isSubmitting.value = true;
    errorMessage.value = '';

    // 驗證表單
    if (!selectedActivity.value || !formData.value.match_time || !formData.value.meeting_city || !formData.value.meeting_district) {
      errorMessage.value = '請填寫所有必填欄位';
      return;
    }

    // 驗證時間
    const matchTime = new Date(formData.value.match_time);
    const now = new Date();
    if (!Number.isFinite(matchTime.getTime()) || matchTime <= now) {
      errorMessage.value = '揪團時間必須是未來時間';
      return;
    }

    const matchData = {
      activity_id: selectedActivity.value.id,
      match_time: matchTime.toISOString(),
      meeting_city: formData.value.meeting_city,
      meeting_district: formData.value.meeting_district,
      ...(selectedActivity.value.store_brand && {
        meeting_name: formData.value.meeting_name,
        meeting_address: formData.value.meeting_address,
      }),
    };

    const response = await ApiService.createMatch(matchData);

    toast.success('已發起揪團！');

    const id = response.data.data.id;
    await router.push(treePartner.value
      ? { path: '/', query: { farm: 'trees', friend: treePartner.value, share: id } }
      : '/matches/' + id);
  } catch (error) {
    console.error('發起揪團失敗:', error);
    errorMessage.value = error instanceof Error ? error.message : '發起揪團失敗，請重試';
  } finally {
    isSubmitting.value = false;
  }
};

onMounted(() => {
  loadActivities();
});
</script>

<style scoped>
@supports selector(::picker(select)) {
  .activity-select,
  .activity-select::picker(select) {
    appearance: base-select;
  }

  .activity-select::picker(select) {
    @apply rounded-xl border border-gray-200 bg-white p-1 shadow-lg;
    inline-size: anchor-size(width);
    max-block-size: min(24rem, 55dvh);
    overflow: auto;
  }

  .activity-select legend {
    @apply block w-full rounded-md bg-slate-100 px-3 py-1.5 text-sm font-bold text-slate-700;
  }

  .activity-select [data-brand='7-11'] legend {
    @apply bg-amber-50 text-amber-900;
  }

  .activity-select [data-brand='familymart'] legend {
    @apply bg-emerald-50 text-emerald-900;
  }

  .activity-select option {
    @apply min-h-11 rounded-md px-3 py-2 font-normal text-gray-900;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .activity-select option:checked {
    @apply bg-primary-50 font-semibold;
  }

  .activity-option-label {
    min-inline-size: 0;
  }

  .activity-option-name {
    @apply font-bold text-sky-900;
  }

  .activity-option-name [class^='keyword-'] {
    @apply inline-block rounded px-0.5;
  }

  .keyword-size { @apply bg-sky-100 text-sky-900; }
  .keyword-temperature { @apply bg-cyan-100 text-cyan-900; }
  .keyword-feature { @apply bg-amber-100 text-amber-900; }
  .keyword-type { @apply bg-emerald-100 text-emerald-900; }
  .keyword-ingredient { @apply bg-purple-100 text-purple-900; }
  .keyword-sweetness { @apply bg-rose-100 text-rose-900; }

  .activity-option-offer,
  .activity-option-location {
    @apply inline-block max-w-full text-sm;
  }

  .activity-option-offer {
    @apply font-semibold text-slate-800;
  }

  .activity-option-location {
    @apply text-sm font-normal text-slate-600;
  }
}
</style>
