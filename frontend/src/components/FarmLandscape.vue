<template>
  <svg aria-hidden="true" viewBox="0 0 720 222" preserveAspectRatio="xMidYMax meet"
    class="landscape" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <defs>
      <g :id="uid + '-cloud'" fill="#fffdf2">
        <path d="M0 20Q0 10 13 11C17-7 41-8 47 10Q63 8 65 20Z"/>
      </g>
      <g :id="uid + '-tree'">
        <ellipse rx="21" ry="9" cy="-5" fill="#607d38" opacity=".35"/>
        <path d="M0-4v-38m0 25-9-11m9 4 8-12" stroke="#795131" stroke-width="5"/>
        <path d="M1-76C-15-76-29-38-17-28Q-6-19 1-23C22-16 27-36 17-52Q11-76 1-76" fill="#447b52"/>
        <path d="M-2-74Q-19-56-17-37Q-6-30 3-42Q10-57-2-74" fill="#75a751"/>
        <path d="m-9-55-3 8" stroke="#b5d66f" stroke-width="4"/>
      </g>
      <g :id="uid + '-bush'" stroke="#304c30" stroke-width="2.4">
        <path d="M-39 0Q-57-11-42-24Q-46-38-30-38C-29-58-7-57 0-47Q20-61 29-41Q49-41 43-24Q61-13 42 0Z" fill="#36744b"/>
        <path d="M-41-27Q-43-36-28-36C-26-53-8-56 0-44Q18-57 27-37Q35-38 40-31Q25-36 19-24Q12-32 0-21Q-14-38-26-25Q-35-31-41-27" fill="#7cb44e" stroke="none"/>
        <path d="M-29-36q11-3 14 8-11 4-14-8Zm29 0q0-11 13-10-2 11-13 10ZM11-8q8-13 19-7-7 12-19 7Z" fill="#a3c95a" stroke-width="1.6"/>
        <g fill="#fc6334" stroke="#6e351e" stroke-width="1.8">
          <circle cx="-13" cy="-23" r="5"/><circle cx="-5" cy="-19" r="5"/>
          <circle cx="24" cy="-29" r="5"/><circle cx="31" cy="-24" r="5"/>
          <circle cx="-31" cy="-9" r="4"/>
        </g>
      </g>
      <g :id="uid + '-post'" stroke="#734822" stroke-width="2">
        <path d="M-6 1v-30l6-5 6 5V1Z" fill="#ffdb93"/><path d="M1-22v14" stroke="#e4ab57"/>
      </g>
      <g :id="uid + '-flower'">
        <path d="M0 0v12" stroke="#58833b" stroke-width="2"/>
        <path d="M0-3V3M-3 0h6" stroke="#fffbe7" stroke-width="5"/>
        <circle r="2.4" fill="#ffac29"/>
      </g>
    </defs>
    <!-- A valley with planted rows, a winding footpath and the homestead. -->
    <circle cx="629" cy="51" r="39" fill="#fff5b0" opacity=".58"/>
    <circle cx="629" cy="51" r="29" fill="#ffcf55"/>
    <use :href="'#' + uid + '-cloud'" x="668" y="37"/>
    <use :href="'#' + uid + '-cloud'" transform="translate(282 46) scale(1.3)"/>
    <use :href="'#' + uid + '-cloud'" transform="translate(540 22) scale(.65)"/>
    <path d="M378 31q7-2 10 5 3-8 10-8m-38 16q6-2 8 4 2-6 7-6" stroke="#7a6445" stroke-width="2.5"/>
    <path d="M0 135Q84 71 197 111Q282 60 339 91T426 83Q522 47 595 101Q679 48 720 64V222H0Z" fill="#a6cbb0"/>
    <path d="M0 130Q78 79 241 129Q345 77 428 118Q616 115 720 77V222H0" fill="#79ab73"/>
    <path d="M0 113Q166 92 379 152L720 97V222H0" fill="#b4d16c"/>
    <path d="M0 153Q93 119 218 118M77 163Q161 127 265 127M184 165Q239 139 305 137M720 120l-132 9m132 10-118 1"
      stroke="#92b953" stroke-width="8"/>
    <path d="M0 163Q163 178 389 137Q539 110 720 149V222H0" fill="#d3e77d"/>
    <g v-for="x in [328, 360, 591, 618, 648, 700]" :key="x">
      <use :href="'#' + uid + '-tree'" :transform="'translate(' + x + ' 147) scale(' + (x % 3 ? .78 : 1.12) + ')'"/>
    </g>
    <use v-if="level >= 3" :href="'#' + uid + '-tree'" transform="translate(284 151) scale(.96)"/>
    <use v-if="level >= 4" :href="'#' + uid + '-tree'" transform="translate(257 153) scale(.65)"/>
    <path d="M505 148Q414 178 471 189Q527 201 485 222H313Q428 196 398 185Q367 163 482 148" fill="#ffdf9b"/>
    <path d="M457 172h11m-40 11h7m8 25h18m-57 3h-6" stroke="#d4aa64" stroke-width="4"/>
    <g stroke="#583720" stroke-width="3">
      <ellipse cx="482" cy="153" rx="113" ry="12" fill="#799643" opacity=".4" stroke="none"/>
      <path d="M409 59V31h20v28" fill="#bc643b"/>
      <rect x="405" y="28" width="28" height="9" rx="2" fill="#ffaf65"/>
      <path d="M418 20q-6-4 1-9" stroke="#fffdf4" stroke-width="6" class="smoke"/>
      <path d="M391 94h153v58H391Z" fill="#f8b960"/>
      <path d="M382 96 411 48h103l33 49H382Z" :fill="paint.base" :data-ornament="placed.roof"/>
      <path d="m396 83 17-28h84M413 85l16-27m4 27 16-27" :stroke="paint.light" stroke-width="5"/>
      <path d="m449 96 62-51 58 51v56H449Z" fill="#fff3cc"/>
      <path d="M450 98v9l61-48 57 48v-9l-57-50Z" stroke="none" fill="#ffcf85"/>
      <path d="M437 96 506 40q5-4 10 0l65 55-7 8-63-52-67 53Z" :fill="paint.edge"/>
      <path d="M391 149h177v6H391Z" fill="#bd7546"/>
      <path d="M489 155v-28a19 19 0 0 1 38 0v28Z" fill="#9c532e"/>
      <path d="M497 153v-25q0-13 11-13t11 13v25" stroke="#d98a46"/>
      <circle cx="516" cy="136" r="3" stroke="none" fill="#ffdc6d"/>
      <path d="M404 110h29v24h-29ZM539 111h19v21h-19Z" fill="#a4d7ce"/>
      <path d="M419 110v24m-15-12h29m106-1h19m-9-10v21m-148 4h35m100-2h25"/>
      <circle cx="510" cy="84" r="15" fill="#faca75"/>
      <g transform="rotate(34 510 84)">
        <ellipse cx="510" cy="84" rx="7" ry="10" fill="#814628" stroke-width="2"/>
        <path d="M510 75c6 9-6 9 0 18" stroke="#ffe597" stroke-width="2"/>
      </g>
      <g v-if="level >= 2">
        <path d="M562 64V19" stroke-width="4"/>
        <path d="M563 18q11-6 29 1l-6 8 6 7q-13-6-29 0Z" :fill="level >= 7 ? '#ffcb37' : '#f36b36'"/>
      </g>
      <g v-if="level >= 5">
        <path d="M389 101h54l7 14q-6 9-13 1-7 8-14 0-7 8-14 0-7 8-14 0-7 8-13-1Z" :fill="placed.roof ? paint.base : '#f55c2b'"/>
        <path d="m401 104-3 10m29-10 2 10m-16-10v10" stroke="#fff3d5" stroke-width="7"/>
      </g>
    </g>
    <path d="M7 173q113 5 304-13m254-1 155 16" stroke="#81592a" stroke-width="12"/>
    <path d="M7 172q113 5 304-13m254-1 155 16" stroke="#ffcf84" stroke-width="7"/>
    <use v-for="(x,i) in [32,98,164,230,296,578,642,706]" :key="i" :href="'#' + uid + '-post'" :x="x" :y="i < 5 ? 191-i*3 : 173+(i-5)*7"/>
    <use v-for="(x,i) in [12,90,171,557,666,718]" :key="i" :href="'#' + uid + '-bush'" :transform="'translate(' + x + ' ' + (197 + i%3 * 5) + ') scale(.88)'"/>
    <path d="M0 187Q101 167 334 222H0M720 171Q607 172 499 222H720" fill="#8db94e"/>
    <use v-for="(x,i) in [9,97,206,614,708]" :key="i" :href="'#' + uid + '-bush'" :transform="'translate(' + x + ' ' + (244 - i%3 * 9) + ') scale(1.3)'"/>
    <use v-if="level >= 6" :href="'#' + uid + '-bush'" transform="translate(334 185) scale(.73)"/>
    <use v-if="level >= 8" :href="'#' + uid + '-bush'" transform="translate(372 167) scale(.6)"/>
    <use v-if="level >= 9" :href="'#' + uid + '-bush'" transform="translate(585 165) scale(.6)"/>
    <use v-for="(x,i) in [146,162,272,323,350,536,647,664]" :key="i" :href="'#' + uid + '-flower'" :x="x" :y="198 + i%3*6"/>
    <FarmOrnament v-if="placed.garden" :item="placed.garden" transform="translate(239 65) scale(1.33)" />
    <FarmOrnament v-if="placed.fence" :item="placed.fence" transform="translate(580 69) scale(1.22)" />
    <FarmOrnament v-if="placed.path" :item="placed.path" transform="translate(356 137) scale(.84)" />
    <g v-if="level >= 10" fill="#fff0a1" stroke="#ffaf19" stroke-width="2">
      <path v-for="x in [363,605,677]" :key="x" :transform="'translate(' + x + ' 70)'" d="m0-13 3 10 8 3-8 3-3 10-3-10-8-3 8-3Z"/>
    </g>
  </svg>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';
import type { Layout } from '../../../shared/farmDecor';
import FarmOrnament from './FarmOrnament.vue';
import { roofPaint } from './farmPaint';

const props = defineProps<{ level: number; placed: Layout }>();
const uid = useId();
const paint = computed(() => roofPaint(props.placed.roof));
</script>

<style scoped>
.landscape {
  width: 100%;
  aspect-ratio: 720/222;
  min-height: 165px;
  background: linear-gradient(180deg, #bbebf2, #fff8d9 77%);
}
.smoke { animation: puff 3s ease-in-out infinite; }
@keyframes puff {
  0% { transform: translateY(4px); opacity: 0; }
  40% { opacity: 1; }
  100% { transform: translate(6px, -10px); opacity: 0; }
}
</style>
