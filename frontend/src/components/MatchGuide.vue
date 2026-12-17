<template>
  <ol aria-label="揪團步驟" class="guide">
    <li v-for="step in steps" :key="step.title">
      <img :src="step.src" width="756" height="1088" alt="" class="illustration" />
      <span class="sr-only"><strong>{{ step.title }}</strong>，{{ step.text }}</span>
    </li>
  </ol>
</template>

<script setup lang="ts">
const steps = [
  { src: '/guide-step-1.webp', title: '挑選優惠', text: '找到想喝的咖啡' },
  { src: '/guide-step-2.webp', title: '找到夥伴', text: '發起或加入附近的揪團' },
  { src: '/guide-step-3.webp', title: '一起喝咖啡', text: '約好時間，到店碰面' },
];
</script>

<style scoped>
.guide {
  @apply grid grid-cols-3 gap-2 border-b border-gray-200 py-6 md:gap-6 md:py-8;
}

li {
  @apply relative flex justify-center;
}

.illustration {
  @apply w-full max-w-[236px] lg:max-w-[264px];
}

li + li::before {
  content: '';
  @apply absolute -left-3 top-[40%] h-4 w-5 bg-contain bg-center bg-no-repeat md:-left-8 md:h-6 md:w-8;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 68 24' fill='none' stroke='%23be9569' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 16Q31 -2 63 15' stroke-dasharray='5 6'/%3E%3Cpath d='M57 5l8 11-13 3'/%3E%3C/svg%3E");
}
</style>
