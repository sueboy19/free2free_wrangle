<template>
  <div v-if="credit" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-gray-600 sm:text-sm"
    aria-label="主揪信用">
    <span class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-extrabold"
      :class="credit.successful >= 20 ? 'bg-[#ffe39c] text-[#7e3f00]' : credit.successful ? 'bg-[#ddf2e5] text-[#15624b]' : 'bg-gray-100 text-gray-600'">
      <UiIcon :name="credit.successful ? 'medal' : 'sprout'" class="size-4" />{{ hostRank(credit.successful) }}
    </span>
    <template v-if="credit.successful">
      <span>有效開團 {{ credit.successful }} 次</span>
      <span>{{ credit.partners }} 位夥伴</span>
      <span v-if="credit.ratings" class="text-[#854508]">★ {{ credit.rating?.toFixed(1) }}（{{ credit.ratings }} 則）</span>
      <span v-else>尚無評分</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import UiIcon from './UiIcon.vue';
import { hostRank, type HostCredit } from '../../../shared/hostCredit';
defineProps<{ credit?: HostCredit }>();
</script>
