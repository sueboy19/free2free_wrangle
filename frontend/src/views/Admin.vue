<template>
  <div class="min-h-screen bg-gray-50">
    <!-- 導航列 -->
    <Navigation />

    <!-- 主要內容 -->
    <main class="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
      <!-- 頁面標題 -->
      <div class="mb-6">
        <h1 class="text-2xl font-bold text-gray-900">管理後台</h1>
        <p class="text-gray-600">管理配對活動和地點資訊</p>
      </div>

      <!-- 標籤頁 -->
      <div class="mb-6">
        <nav class="flex flex-wrap gap-x-5 sm:gap-x-8" aria-label="Tabs">
          <button
            @click="activeTab = 'activities'"
            :class="[
              activeTab === 'activities'
                ? 'border-primary-500 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
              'whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm',
            ]"
          >
            配對活動管理
          </button>
          <button
            @click="activeTab = 'locations'"
            :class="[
              activeTab === 'locations'
                ? 'border-primary-500 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
              'whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm',
            ]"
          >
            地點管理
          </button>
          <button
            @click="activeTab = 'stores'"
            :class="[
              activeTab === 'stores'
                ? 'border-primary-500 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
              'whitespace-nowrap py-2 px-1 border-b-2 font-medium text-sm',
            ]"
          >
            門市管理
          </button>
          <button type="button" @click="activeTab = 'moderation'"
            class="whitespace-nowrap border-b-2 px-1 py-2 text-sm font-medium"
            :class="activeTab === 'moderation' ? 'border-primary-500 text-primary-600' : 'border-transparent text-gray-500 hover:text-gray-700'">
            爭議與檢舉
          </button>
        </nav>
      </div>

      <!-- 載入狀態 -->
      <div v-if="isLoading" class="text-center py-12">
        <div
          class="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto"
        ></div>
        <p class="text-gray-500 mt-4">載入中...</p>
      </div>

      <!-- 配對活動管理 -->
      <div v-if="activeTab === 'activities' && !isLoading">
        <div class="mb-4 flex justify-between items-center">
          <h2 class="text-lg font-semibold">配對活動列表</h2>
          <div class="flex space-x-3">
            <button
              v-if="selectedActivityIds.length > 0"
              @click="batchDeleteActivities"
              :disabled="isDeletingActivities"
              class="bg-red-500 hover:bg-red-600 text-white text-sm py-2 px-4 rounded-lg font-medium transition-colors disabled:opacity-50"
            >
              刪除已選 ({{ selectedActivityIds.length }})
            </button>
            <button
              @click="importCoffeePromotions"
              :disabled="isImporting"
              class="btn-secondary flex items-center"
            >
              <svg v-if="isImporting" class="animate-spin -ml-1 mr-2 h-4 w-4" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
              </svg>
              {{ isImporting ? '匯入中...' : '匯入咖啡優惠' }}
            </button>
            <button @click="showActivityForm = !showActivityForm" class="btn-primary">
              {{ showActivityForm ? '取消' : '新增活動' }}
            </button>
          </div>
        </div>

        <!-- 新增活動表單 -->
        <div v-if="showActivityForm" class="card mb-6">
          <h3 class="text-lg font-semibold mb-4">新增配對活動</h3>
          <form @submit.prevent="createActivity">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label class="label">活動標題 *</label>
                <input v-model="activityForm.title" type="text" class="input" required />
              </div>
              <div>
                <label class="label">目標人數 *</label>
                <input
                  v-model="activityForm.target_count"
                  type="number"
                  min="1"
                  class="input"
                  required
                />
              </div>
              <div>
                <label class="label">選擇地點 *</label>
                <select v-model="activityForm.location_id" class="input" required>
                  <option value="">請選擇地點</option>
                  <option v-for="location in locations" :key="location.id" :value="location.id">
                    {{ location.name }}
                  </option>
                </select>
              </div>
              <div>
                <label for="activity-form-brand" class="label">門市品牌</label>
                <select id="activity-form-brand" v-model="activityForm.store_brand" class="input">
                  <option value="">未設定品牌</option>
                  <option v-if="activityForm.store_brand && !isMeetingStoreBrand(activityForm.store_brand)" :value="activityForm.store_brand">
                    {{ activityForm.store_brand }}
                  </option>
                  <option v-for="(label, brand) in meetingStoreBrandLabels" :key="brand" :value="brand">{{ label }}</option>
                </select>
              </div>
              <div class="md:col-span-2">
                <label class="label">活動描述</label>
                <textarea v-model="activityForm.description" class="input" rows="3"></textarea>
              </div>
            </div>
            <div class="flex space-x-4 mt-4">
              <button type="submit" :disabled="isSubmitting" class="btn-primary">
                {{ isSubmitting ? '建立中...' : '建立活動' }}
              </button>
              <button type="button" @click="resetActivityForm" class="btn-secondary">重置</button>
            </div>
          </form>
        </div>

        <!-- 活動列表 -->
        <div class="card">
          <div v-if="activities.length > 0" class="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
            <div class="w-full max-w-md sm:min-w-48 sm:flex-1">
              <label for="admin-activity-search" class="label">搜尋活動名稱或 ID</label>
              <div class="flex items-center gap-2">
                <input id="admin-activity-search" v-model="activitySearch" type="search" class="input min-w-0" placeholder="例如 好咖日 或 #51" />
                <button v-if="activitySearch" type="button" class="btn-secondary shrink-0 whitespace-nowrap" @click="activitySearch = ''">清除搜尋</button>
              </div>
            </div>
            <div class="w-full sm:w-44">
              <label for="admin-activity-brand" class="label">品牌</label>
              <select id="admin-activity-brand" v-model="selectedActivityBrand" class="input h-12">
                <option :value="null">全部品牌</option>
                <template v-for="group in activityGroups" :key="group.brand">
                  <option v-if="group.brand" :value="group.brand">{{ group.label }}</option>
                </template>
                <option value="">未設定品牌</option>
              </select>
            </div>
            <label class="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-3 text-sm font-medium text-slate-800">
              <input v-model="showOlderActivities" type="checkbox" role="switch" class="peer sr-only" />
              <span aria-hidden="true" class="relative h-6 w-11 shrink-0 rounded-full bg-slate-500 transition-colors after:absolute after:start-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:bg-primary-700 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500 peer-focus-visible:ring-offset-2"></span>
              顯示舊期別
            </label>
          </div>
          <div v-if="activities.length === 0" class="text-center py-8">
            <p class="text-gray-500">暫無配對活動</p>
          </div>
          <p v-else-if="visibleActivityGroups.length === 0" class="py-8 text-center text-gray-500" role="status">沒有符合條件的活動</p>
          <div v-else class="overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200">
              <thead class="bg-gray-50">
                <tr>
                  <th class="px-4 py-3 w-12">
                    <input type="checkbox" aria-label="全選活動" :checked="selectedActivityIds.length === visibleActivityIds.size && visibleActivityIds.size > 0" @change="toggleSelectAll" class="w-5 h-5 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer" />
                  </th>
                  <th
                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    活動標題
                  </th>
                  <th
                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    地點
                  </th>
                  <th
                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    目標人數
                  </th>
                  <th
                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    創建者
                  </th>
                  <th
                    class="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                  >
                    操作
                  </th>
                </tr>
              </thead>
              <tbody v-for="group in visibleActivityGroups" :key="group.brand" class="bg-white divide-y divide-gray-200">
                <tr>
                  <th scope="rowgroup" colspan="6" class="px-4 py-2.5 text-left text-sm font-semibold"
                    :class="group.brand === '7-11' ? 'bg-amber-50 text-amber-900' : group.brand === 'familymart' ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-100 text-slate-800'"
                  >
                    {{ group.label }} <span class="ml-2 text-xs font-normal">{{ group.activities.length }} 筆</span>
                  </th>
                </tr>
                <tr v-for="{ activity, startDate, endDate, latest } in group.activities" :key="activity.id">
                  <td class="px-4 py-4 w-12">
                    <input type="checkbox" :aria-label="`選取 ${activity.title} #${activity.id}`" :value="activity.id" v-model="selectedActivityIds" class="w-5 h-5 rounded border-gray-300 text-primary-600 focus:ring-primary-500 cursor-pointer" />
                  </td>
                  <td class="px-6 py-4 whitespace-nowrap">
                    <div class="text-sm font-medium text-gray-900">{{ activity.title }}</div>
                    <div class="text-sm text-gray-500">{{ activity.description }}</div>
                    <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span class="font-medium tabular-nums">#{{ activity.id }}</span>
                      <span v-if="startDate" class="font-semibold tabular-nums text-slate-800">開始 {{ startDate }}</span>
                      <span v-if="endDate" class="tabular-nums">截止 {{ endDate }}</span>
                      <span v-if="latest" class="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-900">{{ startDate ? '最新期別' : '最新一筆' }}</span>
                      <span v-if="activity.unpublished_by_admin" class="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-800">已下架</span>
                    </div>
                  </td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {{ activity.location_name || '未知地點' }}
                  </td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {{ activity.target_count }}
                  </td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {{ activity.creator_name || activity.created_by }}
                  </td>
                  <td class="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <button
                      @click="editActivity(activity)"
                      class="text-primary-600 hover:text-primary-900 mr-4"
                    >
                      編輯
                    </button>
                    <button
                      type="button"
                      :disabled="changingPublication.has(activity.id)"
                      @click="toggleActivityPublication(activity)"
                      class="mr-4 text-primary-700 hover:text-primary-900 disabled:opacity-50"
                    >
                      {{ activity.unpublished_by_admin ? '重新上架' : '下架' }}
                    </button>
                    <button
                      type="button"
                      @click="deleteActivity(activity.id)"
                      :disabled="isDeletingActivities"
                      class="text-red-600 hover:text-red-900 disabled:opacity-50"
                    >
                      刪除
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- 地點管理 -->
      <div v-if="activeTab === 'locations' && !isLoading">
        <div class="mb-4 flex justify-between items-center">
          <h2 class="text-lg font-semibold">地點列表</h2>
          <button type="button" :disabled="isSubmitting" @click="toggleLocationForm" class="btn-primary">
            {{ showLocationForm ? '取消' : '新增地點' }}
          </button>
        </div>

        <!-- 地點表單 -->
        <div v-if="showLocationForm" class="card mb-6">
          <h3 id="location-form-title" ref="locationFormHeading" tabindex="-1" class="text-lg font-semibold mb-4">
            {{ editingLocationId !== null ? '編輯地點' : '新增地點' }}
          </h3>
          <form aria-labelledby="location-form-title" @submit.prevent="saveLocation">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div class="md:col-span-2">
                <label for="location-form-name" class="label">地點名稱 *</label>
                <input id="location-form-name" v-model.trim="locationForm.name" type="text" class="input" required />
              </div>
              <MeetingRegionFields
                v-if="editingLocationId !== null"
                v-model:city="locationFormCity"
                v-model:district="locationFormDistrict"
                id-prefix="location-form"
                required
              />
              <div class="md:col-span-2">
                <label for="location-form-address" class="label">地址 *</label>
                <input
                  id="location-form-address"
                  v-model.trim="locationForm.address"
                  type="text"
                  class="input"
                  required
                  :aria-describedby="editingLocationId !== null ? 'location-form-address-hint' : undefined"
                />
                <p v-if="editingLocationId !== null" id="location-form-address-hint" class="mt-1 text-sm text-gray-600">
                  可輸入完整地址，或只填路名、門牌等詳細地址。
                </p>
              </div>
              <div>
                <label for="location-form-latitude" class="label">緯度 *</label>
                <input
                  id="location-form-latitude"
                  v-model.number="locationForm.latitude"
                  type="number"
                  step="any"
                  class="input"
                  required
                />
              </div>
              <div>
                <label for="location-form-longitude" class="label">經度 *</label>
                <input
                  id="location-form-longitude"
                  v-model.number="locationForm.longitude"
                  type="number"
                  step="any"
                  class="input"
                  required
                />
              </div>
            </div>
            <div class="flex space-x-4 mt-4">
              <button
                type="submit"
                :disabled="isSubmitting || (editingLocationId !== null && (!locationFormCity || !locationFormDistrict))"
                class="btn-primary"
              >
                {{ isSubmitting ? '儲存中…' : editingLocationId !== null ? '儲存地點' : '建立地點' }}
              </button>
              <button type="button" :disabled="isSubmitting" @click="resetLocationForm" class="btn-secondary">
                {{ editingLocationId !== null ? '取消編輯' : '重置' }}
              </button>
            </div>
          </form>
        </div>

        <!-- 地點列表 -->
        <div class="card">
          <div class="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 md:items-end">
            <div class="col-span-2 min-w-0">
              <label for="location-search" class="label">搜尋地點名稱或地址</label>
              <input id="location-search" v-model="locationSearch" type="search" class="input h-12" />
            </div>
            <MeetingRegionFields
              v-model:city="locationCity"
              v-model:district="locationDistrict"
              :unmarked-value="unmarkedLocationCity"
            />
          </div>
          <div v-if="hasLocationFilters" class="mb-4 flex items-center justify-between gap-3">
            <p class="text-sm text-gray-600" role="status">{{ visibleLocations.length }} 筆地點</p>
            <button type="button" class="btn-secondary" @click="clearLocationFilters">清除篩選</button>
          </div>
          <div v-if="visibleLocations.length === 0" class="text-center py-8">
            <p class="text-gray-500">{{ hasLocationFilters ? '找不到符合條件的地點' : '暫無地點' }}</p>
          </div>
          <div v-else class="overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200">
              <thead class="bg-gray-50">
                <tr>
                  <th
                    class="px-3 py-3 text-left text-xs font-medium text-gray-500 md:px-6"
                  >
                    地點<span class="hidden md:inline">名稱</span>
                  </th>
                  <th
                    class="hidden px-6 py-3 text-left text-xs font-medium text-gray-500 md:table-cell"
                  >
                    地址
                  </th>
                  <th
                    class="hidden px-6 py-3 text-left text-xs font-medium text-gray-500 md:table-cell"
                  >
                    座標
                  </th>
                  <th
                    class="px-3 py-3 text-left text-xs font-medium text-gray-500 md:px-6"
                  >
                    操作
                  </th>
                </tr>
              </thead>
              <tbody class="bg-white divide-y divide-gray-200">
                <tr v-for="location in visibleLocations" :key="location.id">
                  <td class="px-3 py-4 text-sm text-gray-900 md:px-6">
                    <div class="break-words font-medium">{{ location.name }}</div>
                    <div class="mt-1 text-sm text-gray-600">
                      {{ location.city || '地區未標記' }}{{ location.district ? ' ' + location.district : '' }}
                    </div>
                    <div class="mt-1 break-words text-gray-700 md:hidden">{{ location.address }}</div>
                    <div class="mt-1 break-words text-xs text-gray-500 md:hidden">
                      {{ location.latitude }}, {{ location.longitude }}
                    </div>
                  </td>
                  <td class="hidden px-6 py-4 text-sm text-gray-500 md:table-cell">
                    {{ location.address }}
                  </td>
                  <td class="hidden px-6 py-4 whitespace-nowrap text-sm text-gray-500 md:table-cell">
                    {{ location.latitude }}, {{ location.longitude }}
                  </td>
                  <td class="px-3 py-4 whitespace-nowrap text-sm font-medium md:px-6">
                    <button
                      :disabled="isSubmitting"
                      @click="editLocation(location)"
                      class="text-primary-600 hover:text-primary-900 mr-4"
                    >
                      編輯
                    </button>
                    <button
                      :disabled="isSubmitting"
                      @click="deleteLocation(location.id)"
                      class="text-red-600 hover:text-red-900"
                    >
                      刪除
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <MeetingStoreCatalogAdmin v-if="activeTab === 'stores' && !isLoading" />
      <ModerationAdmin v-if="activeTab === 'moderation'" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, onMounted, watch } from 'vue';
import { useAuthStore } from '@/stores/auth';
import ApiService, { type Activity, type ManagedLocation } from '@/services/api';
import { useToast } from 'vue-toastification';
import Navigation from '@/components/Navigation.vue';
import MeetingRegionFields from '@/components/MeetingRegionFields.vue';
import MeetingStoreCatalogAdmin from '@/components/MeetingStoreCatalogAdmin.vue';
import ModerationAdmin from '@/components/ModerationAdmin.vue';
import { normalizeRegionName } from '../../../shared/taiwanRegions';
import { isMeetingStoreBrand, meetingStoreBrandLabels } from '../../../shared/meetingStoreBrands';

const authStore = useAuthStore();
const toast = useToast();

const isLoading = ref(false);
const isSubmitting = ref(false);
const isImporting = ref(false);
const activeTab = ref('activities');
const showActivityForm = ref(false);
const showLocationForm = ref(false);
const editingLocationId = ref<number | null>(null);
const locationFormHeading = ref<HTMLHeadingElement | null>(null);
const showOlderActivities = ref(false);
const activitySearch = ref('');
const selectedActivityBrand = ref<string | null>(null);
const selectedActivityIds = ref<number[]>([]);
const changingPublication = ref(new Set<number>());
const isDeletingActivities = ref(false);

const activities = ref<Activity[]>([]);
const promotionDateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
});

function formatPromotionDate(value?: string | null, exclusiveEnd = false) {
  const timestamp = Date.parse(value ?? '');
  return Number.isFinite(timestamp) ? promotionDateFormat.format(timestamp - Number(exclusiveEnd)) : '';
}

function activityTimestamp(value?: string | null) {
  const timestamp = Date.parse(value ?? '');
  return Number.isFinite(timestamp) ? timestamp : Number.NEGATIVE_INFINITY;
}

function compareActivityRecency(a: Activity, b: Activity) {
  return activityTimestamp(a.promotion_starts_at) - activityTimestamp(b.promotion_starts_at)
    || a.id - b.id;
}

const activityGroups = computed(() => {
  const groups = new Map<string, Map<string, Activity[]>>([
    ['7-11', new Map()], ['familymart', new Map()],
  ]);
  const unbranded = new Map<string, Activity[]>();

  for (const activity of activities.value) {
    const brand = activity.store_brand?.trim() ?? '';
    const group = brand ? groups.get(brand) ?? new Map<string, Activity[]>() : unbranded;
    const title = activity.title.trim();
    const periods = group.get(title) ?? [];
    periods.push(activity);
    group.set(title, periods);
    if (brand) groups.set(brand, group);
  }

  groups.set('', unbranded);
  return Array.from(groups, ([brand, activities]) => ({
    brand,
    label: isMeetingStoreBrand(brand) ? meetingStoreBrandLabels[brand] : brand || '未設定品牌',
    activities: Array.from(activities.values())
      .sort((a, b) => Number(b.length > 1) - Number(a.length > 1))
      .flatMap((periods) => {
        periods.sort((a, b) => compareActivityRecency(b, a));
        const visiblePeriods = showOlderActivities.value ? periods : periods.slice(0, 1);
        return visiblePeriods.map((activity, index) => ({
          activity,
          startDate: formatPromotionDate(activity.promotion_starts_at),
          endDate: formatPromotionDate(activity.promotion_ends_at, true),
          latest: periods.length > 1 && index === 0,
        }));
      }),
  })).filter((group) => group.activities.length > 0);
});
const visibleActivityGroups = computed(() => {
  const brand = selectedActivityBrand.value;
  const groups = brand === null ? activityGroups.value : activityGroups.value.filter((group) => group.brand === brand);
  const query = activitySearch.value.normalize('NFKC').trim().toLowerCase();
  if (!query) return groups;

  const id = /^#?\s*(\d+)$/u.exec(query)?.[1];
  return groups.map((group) => ({
    ...group,
    activities: group.activities.filter(({ activity }) => id !== undefined
      ? activity.id === Number(id)
      : activity.title.normalize('NFKC').toLowerCase().includes(query)),
  })).filter((group) => group.activities.length > 0);
});
const visibleActivityIds = computed(() => new Set(
  visibleActivityGroups.value.flatMap((group) => group.activities.map(({ activity }) => activity.id)),
));
watch(visibleActivityIds, (ids) => {
  selectedActivityIds.value = selectedActivityIds.value.filter((id) => ids.has(id));
}, { flush: 'sync' });
const locations = ref<ManagedLocation[]>([]);
const unmarkedLocationCity = 'unmarked';
const locationSearch = ref('');
const locationCity = ref('');
const locationDistrict = ref('');

function normalizeLocationSearch(value: string) {
  return normalizeRegionName(value.normalize('NFKC')).toLowerCase().replace(/\s+/gu, '');
}

const hasLocationFilters = computed(() => Boolean(
  normalizeLocationSearch(locationSearch.value) || locationCity.value || locationDistrict.value,
));
const visibleLocations = computed(() => {
  const query = normalizeLocationSearch(locationSearch.value);
  const selectedCity = locationCity.value;
  return locations.value.filter(({ name, address, city, district }) =>
    (!selectedCity || (selectedCity === unmarkedLocationCity ? !city : city === selectedCity)) &&
    (!locationDistrict.value || district === locationDistrict.value) &&
    (!query || normalizeLocationSearch(name).includes(query) || normalizeLocationSearch(address).includes(query)),
  );
});

function clearLocationFilters() {
  locationSearch.value = '';
  locationCity.value = '';
  locationDistrict.value = '';
}

const activityForm = ref({
  title: '',
  target_count: 2,
  location_id: '',
  description: '',
  store_brand: '',
});

const locationForm = ref({
  name: '',
  address: '',
  latitude: 0,
  longitude: 0,
});
const locationFormCity = ref('');
const locationFormDistrict = ref('');

// 載入活動列表
const loadActivities = async () => {
  try {
    const response = await ApiService.getAdminActivities();
    activities.value = Array.isArray(response.data?.data) ? response.data.data : [];
    if (selectedActivityBrand.value && !activityGroups.value.some((group) => group.brand === selectedActivityBrand.value)) {
      selectedActivityBrand.value = null;
    }
  } catch (error) {
    console.error('載入活動失敗:', error);
    toast.error('載入活動失敗');
  }
};

// 載入地點列表
const loadLocations = async () => {
  try {
    const response = await ApiService.getAdminLocations();
    locations.value = Array.isArray(response.data?.data) ? response.data.data : [];
  } catch (error) {
    console.error('載入地點失敗:', error);
    toast.error('載入地點失敗');
  }
};

// 創建活動
const createActivity = async () => {
  try {
    isSubmitting.value = true;
    await ApiService.createActivity(activityForm.value);
    toast.success('活動建立成功');
    await loadActivities();
    resetActivityForm();
  } catch (error) {
    console.error('建立活動失敗:', error);
    toast.error('建立活動失敗');
  } finally {
    isSubmitting.value = false;
  }
};

// 重置活動表單
const resetActivityForm = () => {
  activityForm.value = {
    title: '',
    target_count: 2,
    location_id: '',
    description: '',
    store_brand: '',
  };
  showActivityForm.value = false;
};

const saveLocation = async () => {
  if (isSubmitting.value) return;
  const id = editingLocationId.value;
  try {
    isSubmitting.value = true;
    if (id !== null) {
      const { data: { data: updated } } = await ApiService.updateLocation(id, {
        ...locationForm.value,
        city: locationFormCity.value,
        district: locationFormDistrict.value,
      });
      locations.value = locations.value.map((location) => location.id === id ? updated : location);
      toast.success('地點更新成功');
    } else {
      await ApiService.createLocation(locationForm.value);
      toast.success('地點建立成功');
      await loadLocations();
    }
    resetLocationForm();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '儲存地點失敗');
  } finally {
    isSubmitting.value = false;
  }
};

// 重置地點表單
const resetLocationForm = () => {
  locationForm.value = {
    name: '',
    address: '',
    latitude: 0,
    longitude: 0,
  };
  editingLocationId.value = null;
  locationFormCity.value = '';
  locationFormDistrict.value = '';
  showLocationForm.value = false;
};

const toggleLocationForm = () => {
  if (showLocationForm.value) resetLocationForm();
  else showLocationForm.value = true;
};

async function toggleActivityPublication(activity: Activity) {
  if (changingPublication.value.has(activity.id)) return;
  const published = activity.unpublished_by_admin === 1;
  if (!published && !window.confirm(
    `確定下架「${activity.title}」？下架後會從首頁和開團選單移除，原揪團連結及報名紀錄會保留。`,
  )) return;

  changingPublication.value.add(activity.id);
  try {
    const { data: { data: result } } = await ApiService.setActivityPublication(activity.id, published);
    activities.value = activities.value.map((row) => row.id === result.id
      ? { ...row, unpublished_by_admin: result.published ? 0 : 1 }
      : row);
    toast.success(result.published ? '活動已重新上架' : '活動已下架');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '無法更新活動上架狀態');
  } finally {
    changingPublication.value.delete(activity.id);
  }
}

// 刪除活動
const deleteActivity = async (id: number) => {
  if (isDeletingActivities.value || !confirm('確定要刪除這個活動嗎？')) return;
  isDeletingActivities.value = true;
  try {
    const { data } = await ApiService.deleteActivity(id);
    if (data.success) toast.success('活動刪除成功');
    else toast.info('活動已不在列表中');
    await loadActivities();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '刪除活動失敗');
  } finally {
    isDeletingActivities.value = false;
  }
};

// 匯入咖啡促銷
const importCoffeePromotions = async () => {
  try {
    isImporting.value = true;
    const response = await ApiService.importCoffeePromotions();
    const result = response.data?.data;
    toast.success(`同步完成，新增 ${result.created} 筆、更新 ${result.updated} 筆、略過 ${result.skipped} 筆`);
    await loadActivities();
  } catch (error) {
    console.error('匯入咖啡優惠失敗:', error);
    toast.error(error instanceof Error ? error.message : '匯入咖啡優惠失敗');
  } finally {
    isImporting.value = false;
  }
};

// 全選/取消全選
const toggleSelectAll = (e: Event) => {
  const checked = (e.target as HTMLInputElement).checked;
  selectedActivityIds.value = checked ? [...visibleActivityIds.value] : [];
};

// 批次刪除
const batchDeleteActivities = async () => {
  const ids = [...selectedActivityIds.value];
  if (isDeletingActivities.value || !ids.length || !confirm(`確定要刪除 ${ids.length} 個活動嗎？`)) return;
  isDeletingActivities.value = true;
  try {
    const { data } = await ApiService.batchDeleteActivities(ids);
    if (data.deleted > 0) toast.success(`已刪除 ${data.deleted} 個活動`);
    else toast.info('選取的活動已不在列表中');
    selectedActivityIds.value = [];
    await loadActivities();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '批次刪除失敗');
  } finally {
    isDeletingActivities.value = false;
  }
};

// 刪除地點
const deleteLocation = async (id: number) => {
  if (confirm('確定要刪除這個地點嗎？')) {
    try {
      await ApiService.deleteLocation(id);
      toast.success('地點刪除成功');
      await loadLocations();
    } catch (error) {
      console.error('刪除地點失敗:', error);
      toast.error('刪除地點失敗');
    }
  }
};

// 編輯活動
const editActivity = (activity: any) => {
  activityForm.value = { ...activity, store_brand: activity.store_brand ?? '' };
  showActivityForm.value = true;
};

// 編輯地點
const editLocation = async ({ id, name, address, latitude, longitude, city, district }: ManagedLocation) => {
  editingLocationId.value = id;
  locationForm.value = { name, address, latitude, longitude };
  locationFormCity.value = city ?? '';
  locationFormDistrict.value = district ?? '';
  showLocationForm.value = true;
  await nextTick();
  locationFormHeading.value?.focus();
};

onMounted(async () => {
  isLoading.value = true;
  await Promise.all([loadActivities(), loadLocations()]);
  isLoading.value = false;
});
</script>
