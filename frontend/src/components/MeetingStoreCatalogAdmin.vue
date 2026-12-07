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
            <option v-for="(label, brand) in brandLabels" :key="brand" :value="brand">{{ label }}</option>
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
      <button type="submit" class="btn-primary" :disabled="loading || saving || !form.district">
        {{ saving ? '儲存中…' : '新增門市' }}
      </button>
    </form>

    <p v-if="loading" role="status" class="text-sm text-gray-600">正在載入已核對門市…</p>
    <div v-else-if="loadError" class="flex items-center gap-3">
      <p role="status" class="text-sm text-gray-600">無法載入已核對門市</p>
      <button type="button" class="btn-secondary" :disabled="saving" @click="loadStores">重新載入</button>
    </div>
    <p v-else-if="stores.length === 0" class="text-sm text-gray-600">尚未收錄門市</p>
    <ul v-else aria-label="門市清單" class="card divide-y divide-gray-200">
      <li v-for="store in stores" :key="store.id" class="py-3 first:pt-0 last:pb-0">
        <p class="break-words font-semibold">{{ brandLabels[store.brand] }} · {{ store.name }}</p>
        <p class="mt-1 break-words text-sm text-gray-600">{{ store.address }}</p>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { useToast } from 'vue-toastification';
import MeetingRegionFields from '@/components/MeetingRegionFields.vue';
import ApiService, { type CatalogMeetingStore } from '@/services/api';

const brandLabels = { '7-11': '7-ELEVEN', familymart: '全家' };
const form = reactive({
  brand: '' as CatalogMeetingStore['brand'] | '',
  city: '',
  district: '',
  name: '',
  address: '',
});
const toast = useToast();
const stores = ref<CatalogMeetingStore[]>([]);
const loading = ref(true);
const loadError = ref(false);
const saving = ref(false);

async function loadStores() {
  loading.value = true;
  loadError.value = false;
  try {
    const { data } = await ApiService.getAdminMeetingStoreCatalog();
    stores.value = data.data;
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

async function addStore() {
  if (loading.value || saving.value || !form.brand || !form.district) return;
  try {
    saving.value = true;
    const { data } = await ApiService.addMeetingStoreToCatalog({ ...form, brand: form.brand });
    form.name = '';
    form.address = '';
    toast.success('門市已新增');
    if (loadError.value) await loadStores();
    else stores.value.unshift(data.data);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '新增門市失敗');
  } finally {
    saving.value = false;
  }
}

onMounted(loadStores);
</script>
