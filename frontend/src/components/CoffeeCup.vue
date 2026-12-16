<template>
  <svg viewBox="0 0 110 102" aria-hidden="true" fill="none" stroke="#4e2c17" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round">
    <ellipse cx="55" cy="92" rx="33" ry="4" fill="#ecdcc8" stroke="none"/>
    <circle cx="55" cy="52" r="41" stroke="none" :fill="iced ? '#e5efdf' : '#fff0d6'"/>
    <g v-if="iced" transform="rotate(9 55 54)">
      <path d="M60 31 66 5H73L67 31" fill="#8bb287"/>
      <path d="M30 31H80L73 85Q73 90 67 90H43Q37 90 37 85Z" fill="#ffefcf"/>
      <path d="M32 36H78L73 73Q65 69 58 77T37 72Z" :fill="black ? '#743d20' : '#c0763d'" stroke="none"/>
      <path d="M32 37H78L75 53Q62 42 58 52T34 53Z" fill="#91491b" stroke="none"/>
      <path d="m39 38 12 3-3 12-11-3Zm20 4 12-4 3 12-12 3Z" fill="#ffca84" stroke="none" opacity=".7"/>
      <rect x="27" y="24" width="56" height="9" rx="4" fill="#fffdfa"/>
      <path d="m40 55 2 18m1 4v2" stroke="#fff6e6"/>
    </g>
    <g v-else transform="rotate(-8 55 54)">
      <path d="M49 17C55 12 45 11 51 5M60 17C66 12 56 11 62 5" />
      <path d="M30 33H80L73 86Q73 90 68 90H42Q37 90 37 86Z" fill="#fffef5"/>
      <path d="M31 47H79L75 75H35Z" :fill="sleeve ?? (black ? '#915532' : '#ff8948')"/>
      <path v-if="gold" d="m44 55 6 5 5-8 5 8 6-5-3 14H47Z" fill="#ffdf62" stroke-width="1.8"/>
      <path v-else d="M55 69C53 67 42 60 47 55Q50 52 55 57Q60 52 63 55C68 60 57 67 55 69Z" fill="#fff8e9" stroke="none"/>
      <path d="M32 31V26Q32 23 36 23H74Q78 23 78 26V31" fill="#a36738"/>
      <rect x="27" y="30" width="56" height="8" rx="3" fill="#753e1d"/>
    </g>
    <path d="m92 19 2 7 6 2-6 2-2 7-2-7-6-2 6-2Z" fill="#ffc14c" stroke-width="2"/>
    <g transform="rotate(-35 14 71)" stroke-width="2">
      <ellipse cx="14" cy="71" rx="9" ry="6" fill="#c58149"/>
      <path d="M6 71c6 4 10-4 16 0" />
    </g>
  </svg>
</template>

<script setup lang="ts">
defineProps<{ iced?: boolean; black?: boolean; sleeve?: string; gold?: boolean }>();
</script>
