<template>
  <svg aria-hidden="true" viewBox="0 0 210 182" fill="none" stroke="#51351f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="105" cy="92" r="82" fill="#fff8dc" stroke="none"/>
    <circle cx="160" cy="46" r="16" fill="#ffda72" stroke="none"/>
    <path d="M23 67q2-9 12-9c4-15 22-13 25 0q10 0 12 9Z" fill="#fff" stroke="none"/>
    <ellipse cx="105" cy="153" rx="98" ry="21" fill="#a6cc71" stroke="none"/>
    <ellipse cx="105" cy="156" rx="79" ry="10" fill="#77a85a" stroke="none"/>
    <g :transform="'translate(105 153) scale(' + scale + ') translate(-105 -153)'">
      <path d="M92 154q8-14 5-42L69 90l4-7 28 18 1-36h7l1 37 26-20 5 8-28 26q-1 24 6 38Z" fill="#ad663e"/>
      <path d="M105 115v31m5-15v5" stroke="#efad63" stroke-width="3"/>
      <path d="M105 90C78 116 40 102 49 79 26 71 33 42 52 40 50 20 76 9 88 20 99-3 132 5 135 24 156 12 179 40 165 57 191 77 155 107 137 94 130 110 107 104 105 90Z" fill="#418651"/>
      <path d="M46 71Q30 52 55 42Q56 13 89 24Q107-5 133 28Q156 19 163 47Q134 32 123 65Q104 44 88 72Q66 52 46 71" fill="#81b94f" stroke="none"/>
      <path d="M65 37q4-9 14-7m20-10 6-3" stroke="#c4df72" stroke-width="5"/>
      <path d="M74 55q1-17 19-16-3 16-19 16Zm41-11q14-7 23 8-14 7-23-8ZM58 84q-9-3-10-12 12-2 16 8" fill="#a6cc52" stroke="#295832"/>
      <g v-for="(p,i) in berries.slice(0, fruit)" :key="i" :transform="'translate(' + p + ')'">
        <path d="m-4 1 4-10 5 9" stroke="#403722" />
        <circle cx="-5" r="6" fill="#e95430"/><circle cx="5" cy="3" r="6.5" fill="#ff7046"/>
        <path d="M-7-2h1m8 3 2-1" stroke="#ffdb9d" stroke-width="2.4"/>
      </g>
      <path d="M94 73v3m22-3v3" stroke-width="4"/>
      <path d="M100 80q5 7 10 0" />
      <path d="M84 80h4m34 0h4" stroke="#ffb180" stroke-width="4"/>
    </g>
    <g v-for="(x,i) in [42,168]" :key="x" :transform="'translate(' + x + ' 141) scale(' + (i ? -1 : 1) + ' 1)'">
      <path d="M-14-7h-3a8 8 0 0 0 0 16h6" fill="#fff9ed"/>
      <path d="M-16-10h32v12q0 14-16 14t-16-14Z" :fill="i ? '#94d6d4' : '#ffad66'"/>
      <ellipse cy="-10" rx="16" ry="4.5" fill="#995830"/>
      <path d="M-7 1v2M7 1v2M-3 5q3 4 6 0" stroke-width="2"/>
      <path v-if="i ? partnerWatered : watered" d="M0-23q-14-9-4-15l4 2q9-7 10 2 0 5-10 11Z" fill="#fa684a"/>
    </g>
    <path v-if="ripe" d="m25 34 3-10 3 10 9 3-9 3-3 10-3-10-9-3Zm157 49 3-10 3 10 9 3-9 3-3 10-3-10-9-3Z" fill="#ffce4b"/>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { treeRules } from '../../../shared/friendTrees';
const props = defineProps<{ points: number; watered?: boolean; partnerWatered?: boolean; ripe?: boolean }>();
const berries = ['76 65', '141 74', '107 37', '55 59', '147 43', '83 87'];
const scale = computed(() => Math.min(1, .58 + props.points / 230));
const fruit = computed(() => props.ripe ? berries.length : Math.floor((props.points % treeRules.cycle) / 17));
</script>
