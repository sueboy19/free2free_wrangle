<template>
  <!-- Each illustration uses a 100 × 100 box and shares its baseline with the other items. -->
  <g :data-ornament="item" fill="none" stroke="#522f20" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="50" cy="90" rx="36" ry="6" fill="#805927" opacity=".21" stroke="none"/>
    <g v-if="item === 'tabby' || item === 'shiba' || item === 'crownCat'" stroke-width="3.6">
      <path v-if="item !== 'shiba'" d="M65 82Q90 86 88 65T76 63Q82 75 65 71Z" fill="#f6a23d"/>
      <path v-else d="M61 75Q70 52 85 60C104 71 79 91 78 76Q89 70 81 68Q77 82 61 84Z" fill="#fff0cf"/>
      <path d="M32 54Q15 87 32 89H67Q82 87 65 54Z" fill="#ef9031"/>
      <path d="M38 68Q50 59 60 68V88H38Z" fill="#ffefce" stroke="none"/>
      <path d="M33 88q-1-14 10-8l2 8Zm21 0 2-8q11-6 10 8Z" fill="#fff9db"/>
      <path d="M32 58h34l-3 9H35Z" fill="#278379"/>
      <circle cx="49" cy="68" r="5" fill="#ffdb57" stroke-width="2.6"/>
      <path d="M19 35Q16 4 24 10L39 21Q49 18 59 21L75 10Q83 6 79 35C94 73 4 73 19 35Z" fill="#ffa940"/>
      <path d="m25 19 7 7-8 3Zm48 0-7 7 8 3Z" fill="#e86c51" stroke="none"/>
      <g v-if="item !== 'shiba'">
        <g v-if="item === 'crownCat'" stroke-width="2.5">
          <path d="M36 21 32 5l11 7 6-10 7 10 11-7-5 16Z" fill="#ffda35"/>
          <circle cx="49" cy="15" r="3" fill="#e44242" stroke-width="1"/>
          <path d="m31 61 18 5 17-5-3 10-14-4-15 4Z" fill="#b82e30"/>
        </g>
        <path d="M41 25l2 5m6-6v6m8-5-2 5" stroke="#b66222" stroke-width="4"/>
        <path d="m23 47-12-2m12 7-10 3m62-8 13-2m-13 7 10 3" stroke-width="2.6"/>
        <path d="M31 43q4-8 8 0m20 0q4-8 8 0M43 49q2 5 6 0 4 5 6 0" stroke-width="3"/>
      </g>
      <g v-else>
        <path d="M20 43q8 0 14 6Q49 33 64 49q7-6 14-6C75 66 24 66 20 43Z" fill="#fff1cd" stroke="none"/>
        <path d="M33 40v2m32-2v2" stroke-width="5"/>
        <path d="M31 33h4m28 0h4" stroke="#fff1cd" stroke-width="4"/>
        <path d="M43 50q6 2 12 0-1 15-12 0Z" fill="#fb7d77" stroke-width="2.4"/>
        <path d="M46 46h6l-3 2Z" fill="#522f20"/>
      </g>
    </g>
    <g v-else-if="item === 'blossom'">
      <path d="M33 90q18-10 10-29L24 42l7-2 17 12 5-23 4 26 21-17-4 12-17 16q-2 18 10 24Z" fill="#ab6b42"/>
      <path d="m46 84 4-20" stroke="#f4b961" stroke-width="3"/>
      <path d="M19 35C9 18 29 13 33 17Q48-5 66 15 89 11 84 34C103 39 94 60 82 58Q75 72 56 60 48 71 37 62 25 70 18 58C2 58 2 39 19 35Z" fill="#e98599"/>
      <path d="M11 46Q9 40 21 36 13 19 34 19 47 0 65 17 86 14 81 35 93 36 90 46 80 40 74 48 63 40 57 51 44 39 36 51 22 41 11 46" fill="#ffc2cc" stroke="none"/>
      <g v-for="([x,y],i) in [[29,32],[49,20],[65,37],[42,48],[77,50],[20,51]]" :key="i" :transform="'translate('+x+' '+y+')'">
        <path d="M-4 0h8M0-4v8" stroke="#fff2e5" stroke-width="6"/>
        <circle r="2.3" fill="#ff9c34" stroke="none"/>
      </g>
      <path d="m19 78 4 2m62-10-4 2M26 88h4m42-3 3-1" stroke="#f19bab" stroke-width="4"/>
    </g>
    <g v-else-if="item === 'mill' || item === 'royalMill'">
      <path d="M24 89 35 40H65L76 89Z" fill="#fff3cb"/>
      <path d="M60 46l8 42H57V46Z" fill="#ffce90" stroke="none"/>
      <path d="M26 44Q49 1 74 44Z" :fill="item === 'royalMill' ? '#5c3c95' : '#ee683d'"/>
      <path d="M43 90V77a7 7 0 0 1 14 0v13Z" fill="#ab6f45"/>
      <path d="M22 90h56M35 59h6m20 5h4" stroke-width="4"/>
      <g transform="rotate(32 50 41)">
        <g v-for="n in 4" :key="n" :transform="'rotate('+(n*90)+' 50 41)'">
          <path d="M50 41V2h10l-1 29h-9" :fill="item === 'royalMill' ? '#bfb4ff' : '#ffe293'"/>
          <path d="M52 10h6m-6 7h6m-6 7h6" stroke="#a26536" stroke-width="1.8"/>
        </g>
        <circle cx="50" cy="41" r="7" fill="#e87a34"/>
        <path v-if="item === 'royalMill'" d="m50 28 4 9 10 1-8 7 2 10-8-5-9 5 3-10-8-7 10-1Z" fill="#ffda49"/>
      </g>
    </g>
    <g v-else-if="item === 'lamp'">
      <circle cx="50" cy="33" r="29" fill="#ffeb86" opacity=".56" stroke="none"/>
      <path d="M46 45h8v37h-8ZM35 90l4-10h22l4 10Z" fill="#2f6959"/>
      <path d="M33 25h34l-5 24H38Z" fill="#ffdb58"/>
      <path d="M45 28l1 17m9-17-1 17" stroke="#fffbd1" stroke-width="7"/>
      <path d="M29 26 50 10l21 16ZM37 47h26l-5 7H42Z" fill="#387767"/>
      <circle cx="50" cy="9" r="4" fill="#ffae3c"/>
      <path d="M49 62q-17-11-19-1-2 12 19 1 18-11 20 0 0 11-20 0l-10 13m11-13 11 13" fill="#f56743"/>
      <path d="M15 32h8m-4-4v8m56 0h10m-5-5v10" stroke="#fffbd1" stroke-width="3.5"/>
    </g>
    <g v-else-if="item === 'cart' || item === 'royalCart'">
      <path d="M24 70 13 43H5m66 25 11 20M22 67h58" stroke-width="4"/>
      <path d="M23 48Q6 22 29 28 27 9 45 23 64 2 71 27 99 18 82 51Z" fill="#4c8c50"/>
      <g v-for="([x,y],i) in [[32,32],[51,24],[71,33],[42,43],[60,43],[83,42]]" :key="i"
        :transform="'translate('+x+' '+y+')'" stroke-width="2">
        <path d="M0-7Q8-13 8-4 17 2 7 5 6 14 0 8-9 14-8 5-17 0-8-4-8-13 0-7Z" :fill="['#ffe584','#ff8891','#fff2ce'][i%3]"/>
        <circle r="3" fill="#ff9b21" stroke="none"/>
      </g>
      <path d="M19 48h72l-7 20H25Z" :fill="item === 'royalCart' ? '#258370' : '#e78949'"/>
      <path v-if="item === 'royalCart'" d="M21 39 14 15l17 11L51 4l13 19 19-12-3 30Z" fill="#ffda47"/>
      <path d="M17 46h76v7H17Z" fill="#ffcb76"/>
      <path d="M37 55v9m17-9v9m17-9v9"/>
      <circle cx="39" cy="76" r="15" fill="#ffdf9b" stroke-width="4"/>
      <path d="M39 62v28M25 76h28M29 66l20 20M29 86l20-20" stroke-width="2"/>
      <circle cx="39" cy="76" r="4" fill="#bc6936"/>
    </g>
    <g v-else stroke-width="3.5">
      <path d="M14 49h72v37H14Z" fill="#ffda94"/>
      <path d="M6 51 24 18H68L90 51Z" :fill="paint.base"/>
      <path d="m18 44 10-18h33M32 44l9-18m5 18 8-18" :stroke="paint.light" stroke-width="5"/>
      <path d="M45 49 67 26l20 23v37H45Z" fill="#fff3cc"/>
      <path d="M36 51 67 16l29 35-6 5-23-26-25 26Z" :fill="paint.edge"/>
      <path d="M59 86V70q7-14 14 0v16M10 86h81" fill="#ab6439"/>
      <path d="M22 60h15v14H22Z" fill="#a4d7ce"/>
    </g>
  </g>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { DecorId } from '../../../shared/farmDecor';
import { roofPaint } from './farmPaint';

const props = defineProps<{ item: DecorId }>();
const paint = computed(() => roofPaint(props.item));
</script>
