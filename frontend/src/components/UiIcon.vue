<template>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="shrink-0">
    <path :d="paths[name]" />
  </svg>
</template>

<script setup lang="ts">
const paths = {
  shop: 'M4 11v10h16V11M2 8l3-5h14l3 5q0 6-5 2-3 4-5 0-2 4-5 0-5 4-5-2ZM9 21v-6h6v6M9 3 7 9m8-6 2 6',
  decor: 'm3 12 9-8 9 8M5 11v10h14V11M12 18c-9-5-2-9 0-6 2-3 9 1 0 6Z',
  podium: 'M2 21v-9h6V9h8v6h6v6H2ZM8 12v9m8-6v6M12 1l.9 1.8 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3Z',
  flag: 'M5 22V3m0 1c5-5 9 4 15 0v10c-6 4-10-5-15 0',
  sprout: 'M12 21v-8C5 13 3 10 3 5c7 0 9 4 9 8Zm0 3c0-6 4-9 10-9 0 6-4 9-10 9Zm-7 5h14',
  drop: 'M12 2c-2 4-7 8-7 13a7 7 0 0 0 14 0c0-5-5-9-7-13ZM9 15q0 2 2 3',
  trophy: 'M6 3h12v6a6 6 0 1 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-5 1h10',
  book: 'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
  heart: 'M12 21C8 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-6 10-10 13Z',
  medal: 'M6 10a6 6 0 1 1 12 0 6 6 0 1 1-12 0Zm2 5-2 7 6-3 6 3-2-7m-7-5 2 2 4-4',
  sun: 'M7 12a5 5 0 1 1 10 0 5 5 0 1 1-10 0Zm5-10v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  gift: 'M2 8h20v5H2ZM4 13v8h16v-8m-8-5v13m0-13C0 9 5-3 12 8c7-11 12 1 0 0Z',
  bean: 'M19 4C14-1 2 8 2 15a7 7 0 0 0 7 7c7 0 16-12 10-18ZM19 4c-9 2-4 13-15 16',
  basket: 'M2 10h20l-3 11H5L2 10Zm4 0 4-7m8 7-4-7m-5 11 1 3m5-3-1 3',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9v.4',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4m-7 8 2 2 4-4',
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
