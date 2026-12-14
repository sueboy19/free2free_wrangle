<template>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="shrink-0">
    <path :d="paths[name]" />
  </svg>
</template>

<script setup lang="ts">
const paths = {
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  users: 'M14 7.5a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1M17 4a4 4 0 0 1 0 7.2M19 14a5 5 0 0 1 3 4.6V20',
  coffee: 'M3 9h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM17 10h2a3 3 0 0 1 0 6h-2M6 3v2m4-3v3m4-2v2',
  ticket: 'M4 5h16a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6V7a2 2 0 0 1 2-2Zm10 0v2m0 4v2m0 4v2',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  plus: 'M5 12h14M12 5v14',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 5.5 5 5',
  refresh: 'M21 4v6h-6m5-1a8.5 8.5 0 1 0 .3 5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 18 18 6M6 6l12 12',
  check: 'm5 12 4 4L19 6',
  bell: 'M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7Zm5 10a2.5 2.5 0 0 0 4 0',
};
defineProps<{ name: keyof typeof paths }>();
</script>
