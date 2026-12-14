<template>
  <div class="min-w-0">
    <label :for="`${idPrefix}-city`" class="label">縣市<span v-if="required"> *</span></label>
    <select :id="`${idPrefix}-city`" v-model="city" :required="required" class="input h-12" @change="district = ''">
      <option value="">{{ required ? '請選擇縣市' : '所有縣市' }}</option>
      <option v-if="unmarkedValue" :value="unmarkedValue">地區未標記</option>
      <option v-for="option in taiwanCities" :key="option" :value="option">{{ option }}</option>
    </select>
  </div>
  <div class="min-w-0">
    <label :for="`${idPrefix}-district`" class="label">行政區<span v-if="required"> *</span></label>
    <select :id="`${idPrefix}-district`" v-model="district" :required="required" :disabled="!canSelectDistrict" class="input h-12 disabled:bg-gray-100 max-[359px]:px-1 max-[359px]:text-sm">
      <option value="">{{ !canSelectDistrict ? '請先選擇縣市' : required ? '請選擇行政區' : '所有行政區' }}</option>
      <option v-for="option in districts" :key="option" :value="option">{{ option }}</option>
    </select>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { districtsForCity, taiwanCities } from '../../../shared/taiwanRegions';

const props = withDefaults(defineProps<{ required?: boolean; unmarkedValue?: string; idPrefix?: string }>(), {
  idPrefix: 'meeting',
});
const city = defineModel<string>('city', { required: true });
const district = defineModel<string>('district', { required: true });
const canSelectDistrict = computed(() => Boolean(city.value) && city.value !== props.unmarkedValue);
const districts = computed(() => districtsForCity(city.value));
</script>
