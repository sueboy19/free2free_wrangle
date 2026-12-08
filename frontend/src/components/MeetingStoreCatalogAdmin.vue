<template>
  <section aria-labelledby="meeting-store-catalog-title" class="space-y-4">
    <h2 id="meeting-store-catalog-title" class="text-lg font-semibold">已核對門市</h2>
    <form aria-labelledby="meeting-store-catalog-add" class="card space-y-4" @submit.prevent="addStore">
      <div>
        <h3 id="meeting-store-catalog-add" class="font-semibold">新增門市</h3>
        <p class="mt-1 text-sm text-gray-600">請先核對門市名稱與地址，再加入開團時可搜尋的門市。</p>
      </div>
      <fieldset :disabled="saving" class="grid grid-cols-2 gap-3">
        <div class="col-span-2">
          <label for="catalog-brand" class="label">品牌 *</label>
          <select id="catalog-brand" v-model="form.brand" class="input" required>
            <option value="" disabled>請選擇品牌</option>
            <optgroup v-for="group in brandGroups" :key="group.key" :label="group.label">
              <option v-for="[value, label] in group.brands" :key="value" :value="value">{{ label }}</option>
            </optgroup>
          </select>
        </div>
        <MeetingRegionFields v-model:city="form.city" v-model:district="form.district" id-prefix="catalog" required />
        <div class="col-span-2">
          <label for="catalog-name" class="label">門市名稱 *</label>
          <input id="catalog-name" v-model.trim="form.name" class="input" maxlength="100" required />
        </div>
        <div class="col-span-2">
          <label for="catalog-address" class="label">門市地址 *</label>
          <input id="catalog-address" v-model.trim="form.address" class="input" maxlength="200" required />
        </div>
      </fieldset>
      <button type="submit" class="btn-primary" :disabled="saving || !form.district">
        {{ saving ? '儲存中…' : '新增門市' }}
      </button>
    </form>

    <div role="group" aria-label="門市篩選" class="card space-y-3">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div class="col-span-2 min-w-0">
          <label for="catalog-filter-search" class="label">搜尋店名或地址</label>
          <input id="catalog-filter-search" v-model="search" type="search" class="input h-12" maxlength="120" />
        </div>
        <div class="col-span-2 min-w-0 md:col-span-1">
          <label for="catalog-filter-brand" class="label">品牌</label>
          <select id="catalog-filter-brand" v-model="brand" class="input h-12">
            <option value="">全部品牌</option>
            <optgroup v-for="group in brandGroups" :key="group.key" :label="group.label">
              <option v-for="[value, label] in group.brands" :key="value" :value="value">{{ label }}</option>
            </optgroup>
          </select>
        </div>
        <MeetingRegionFields v-model:city="city" v-model:district="district" id-prefix="catalog-filter" />
      </div>
      <button v-if="hasFilters" type="button" class="btn-secondary" @click="clearFilters">清除篩選</button>
    </div>
    <nav v-if="pageCount > 1 && !loadError" aria-label="門市分頁" class="flex flex-wrap items-center justify-center gap-3">
      <button type="button" class="btn-secondary" :disabled="loading || page === 1" @click="page -= 1">上一頁</button>
      <span class="text-sm text-gray-600">第 {{ page }} 頁，共 {{ pageCount }} 頁</span>
      <button type="button" class="btn-secondary" :disabled="loading || page >= pageCount" @click="page += 1">下一頁</button>
    </nav>

    <p v-if="loading" role="status" class="text-sm text-gray-600">正在載入已核對門市…</p>
    <div v-else-if="loadError" class="flex items-center gap-3">
      <p role="status" class="text-sm text-gray-600">無法載入已核對門市</p>
      <button type="button" class="btn-secondary" @click="refresh += 1">重新載入</button>
    </div>
    <p v-else-if="stores.length === 0" role="status" class="text-sm text-gray-600">
      {{ hasFilters ? '沒有符合條件的門市' : '尚未收錄門市' }}
    </p>
    <template v-else>
      <p role="status" class="text-sm text-gray-600">共 {{ total }} 筆門市</p>
      <div role="group" aria-label="門市清單" class="space-y-4">
        <section v-for="group in storeGroups" :key="group.key" class="card !p-0 overflow-hidden">
          <h3 :id="'catalog-group-' + group.key" :class="group.headingClass" class="px-4 py-2 font-semibold">
            {{ group.label }}
          </h3>
          <ul :aria-labelledby="'catalog-group-' + group.key" class="divide-y divide-gray-200 px-4">
            <li v-for="store in group.stores" :key="store.id" class="py-3">
              <p class="break-words font-semibold">{{ brandLabels[store.brand] }} · {{ store.name }}</p>
              <p class="mt-1 break-words text-sm text-gray-600">{{ store.address }}</p>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useToast } from 'vue-toastification';
import MeetingRegionFields from '@/components/MeetingRegionFields.vue';
import ApiService, { type CatalogMeetingStore } from '@/services/api';
import { meetingStoreBrandLabels as brandLabels } from '../../../shared/meetingStoreBrands';

const categories = [
  { key: 'convenience', label: '便利商店', headingClass: 'bg-amber-50 text-amber-900' },
  { key: 'beverage', label: '飲料店', headingClass: 'bg-emerald-50 text-emerald-900' },
] as const;

function storeCategory(brand: string) {
  return brand === '7-11' || brand === 'familymart' ? 'convenience' : 'beverage';
}

const brandGroups = categories.map((category) => ({
  ...category,
  brands: Object.entries(brandLabels).filter(([brand]) => storeCategory(brand) === category.key),
}));

const form = reactive({
  brand: '' as CatalogMeetingStore['brand'] | '',
  city: '',
  district: '',
  name: '',
  address: '',
});
const toast = useToast();
const PAGE_SIZE = 25;
const brand = ref('');
const city = ref('');
const district = ref('');
const search = ref('');
const page = ref(1);
const refresh = ref(0);
const stores = ref<CatalogMeetingStore[]>([]);
const storeGroups = computed(() => categories.map((category) => ({
  ...category,
  stores: stores.value.filter((store) => storeCategory(store.brand) === category.key),
})).filter((group) => group.stores.length > 0));
const total = ref(0);
const loading = ref(true);
const loadError = ref(false);
const saving = ref(false);

const filters = computed(() => ({
  brand: brand.value || undefined,
  city: city.value || undefined,
  district: district.value || undefined,
  q: search.value.trim() || undefined,
}));
const hasFilters = computed(() => Boolean(filters.value.brand || filters.value.city || filters.value.q));
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)));

watch(filters, () => { page.value = 1; }, { flush: 'sync' });
watch([filters, page, refresh], ([query, currentPage], previous, onCleanup) => {
  const request = new AbortController();
  loading.value = true;
  loadError.value = false;
  const delay = previous?.[0] && query.q !== previous[0].q ? 250 : 0;
  const timer = window.setTimeout(async () => {
    try {
      const { data } = await ApiService.getAdminMeetingStoreCatalog(
        { ...query, page: currentPage, limit: PAGE_SIZE }, request.signal,
      );
      if (request.signal.aborted) return;
      total.value = data.total;
      if (currentPage > pageCount.value) page.value = pageCount.value;
      else stores.value = data.data;
    } catch {
      if (!request.signal.aborted) loadError.value = true;
    } finally {
      if (!request.signal.aborted) loading.value = false;
    }
  }, delay);
  onCleanup(() => {
    window.clearTimeout(timer);
    request.abort();
  });
}, { immediate: true });

function clearFilters() {
  search.value = '';
  brand.value = '';
  city.value = '';
  district.value = '';
}

async function addStore() {
  if (saving.value || !form.brand || !form.district) return;
  try {
    saving.value = true;
    await ApiService.addMeetingStoreToCatalog({ ...form, brand: form.brand });
    form.name = '';
    form.address = '';
    toast.success('門市已新增');
    refresh.value += 1;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '新增門市失敗');
  } finally {
    saving.value = false;
  }
}
</script>
