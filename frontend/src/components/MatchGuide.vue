<template>
  <ol aria-label="揪團步驟" class="guide">
    <li>
      <svg viewBox="0 0 94 80" class="illustration" aria-hidden="true">
        <circle cx="47" cy="40" r="36" fill="#ffe8c6" stroke="none"/>
        <g transform="rotate(-17 46 41)">
          <path d="M17 20H75Q79 20 79 24V33A7 7 0 0 0 79 47V56Q79 60 75 60H17Q13 60 13 56V47A7 7 0 0 0 13 33V24Q13 20 17 20Z" fill="#ff9657"/>
          <path d="M61 21V59" stroke-dasharray="4 5"/>
          <path d="M31 51 48 29" stroke-width="4"/>
          <circle cx="32" cy="34" r="4.5" fill="white"/><circle cx="47" cy="46" r="4.5" fill="white"/>
        </g>
        <path d="m11 28-6-2m10-5-3-7m66 42 3 6 6 2-6 2-3 6-2-6-6-2 6-2Z" fill="#ffbc2c" />
      </svg>
      <div><strong>挑選優惠</strong><p>找到想喝的咖啡</p></div>
    </li>
    <li>
      <svg viewBox="0 0 94 80" class="illustration" aria-hidden="true">
        <circle cx="47" cy="40" r="36" fill="#e4eedc" stroke="none"/>
        <path d="M38 15H73Q84 15 84 26V39Q84 50 73 50H70L73 59L57 50H38Q27 50 27 39V26Q27 15 38 15Z" fill="#8ebc8b" />
        <path d="M20 30H47Q57 30 57 41V50Q57 60 47 60H31L18 68L20 60Q10 60 10 50V41Q10 30 20 30Z" fill="#fffdf4"/>
        <path d="M33 54C31 52 21 46 25 41Q29 37 33 42Q38 37 41 41C45 46 36 52 33 54Z" fill="#ff7432"/>
        <path d="M62 29v2m11-2v2m-9 5q4 5 7 0M25 21l-6-7m2 11-8-2" />
      </svg>
      <div><strong>找到夥伴</strong><p>發起或加入附近的揪團</p></div>
    </li>
    <li>
      <svg viewBox="0 0 94 80" class="illustration" aria-hidden="true">
        <circle cx="47" cy="40" r="36" fill="#ffedbe" stroke="none"/>
        <g transform="rotate(14 32 48)">
          <path d="M16 27H45L42 65Q42 68 39 68H22Q19 68 19 65Z" fill="#fffaf0"/>
          <path d="M17 38H44L43 57H18Z" fill="#f47b3e"/>
          <path d="M16 25V21H45V25L48 27V31H13V27Z" fill="#935936"/>
          <path d="M30 52Q20 45 27 44L30 46Q36 41 36 46Q36 49 30 52Z" fill="white" stroke="none"/>
        </g>
        <g transform="rotate(-14 65 48)">
          <path d="M50 31H79L75 66Q75 68 72 68H57Q54 68 54 66Z" fill="#ffe9b5"/>
          <path d="M51 38Q56 42 62 39T78 40L76 57Q63 53 53 59Z" fill="#cf8549" stroke="none"/>
          <path d="M68 29 73 14H79" stroke-width="4"/>
          <rect x="48" y="26" width="33" height="6" rx="3" fill="#fffaf0"/>
          <path d="M56 35 59 58" stroke="#fffaf0"/>
        </g>
        <path d="m41 11-3-6m8 6 2-7m4 10 5-4" />
      </svg>
      <div><strong>一起喝咖啡</strong><p>約好時間，到店碰面</p></div>
    </li>
  </ol>
</template>

<style scoped>
.guide {
  @apply grid grid-cols-3 gap-1 border-b border-gray-200 py-5 md:gap-6 md:py-7;
}

li {
  @apply relative flex flex-col items-center justify-center gap-1 text-center md:flex-row md:gap-3 md:text-left lg:gap-5;
}

.illustration {
  @apply w-14 shrink-0 sm:w-[68px] lg:w-[84px];
  fill: none;
  stroke: #492914;
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

strong { @apply text-sm font-extrabold tracking-wide text-gray-900 md:text-lg lg:text-xl; }
p { @apply mt-1 hidden text-sm text-gray-600 md:block lg:text-[15px]; }

li + li::before {
  content: '';
  @apply absolute -left-4 top-5 h-4 w-7 bg-contain bg-center bg-no-repeat md:-left-7 md:top-[35%] md:h-6 md:w-8 lg:-left-11 lg:w-16;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 68 24' fill='none' stroke='%23be9569' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 16Q31 -2 63 15' stroke-dasharray='5 6'/%3E%3Cpath d='M57 5l8 11-13 3'/%3E%3C/svg%3E");
}
</style>
