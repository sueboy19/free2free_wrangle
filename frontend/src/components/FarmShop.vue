<template>
  <section :aria-label="inventory ? '莊園裝飾' : '咖啡豆商店'">
    <div ref="stage" class="overflow-hidden rounded-2xl border border-[#e9d7bd] bg-white">
      <div class="relative">
        <FarmLandscape :level="level" :placed="layout" class="!min-h-[114px]" />
        <div class="absolute left-3 top-2 text-[#234636] sm:left-5 sm:top-4">
          <h3 class="text-sm font-black sm:text-lg">{{ preview ? '裝飾預覽' : '我的莊園' }}</h3>
          <p class="mt-0.5 flex items-center gap-1 text-xs font-bold sm:text-sm">
            <UiIcon name="bean" class="size-4" />餘額 {{ beans.toLocaleString() }} 顆
          </p>
        </div>
      </div>
      <template v-if="selected && item">
        <div v-if="confirming" class="p-3 text-center">
          <p class="text-sm font-bold">花 {{ item.price }} 顆購買「{{ item.name }}」並擺放？</p>
          <p class="mt-1 text-xs text-gray-600">購買後剩 {{ (beans - item.price).toLocaleString() }} 顆{{ replacing ? '，原裝飾會收回收藏' : '' }}</p>
          <div class="mt-3 flex justify-center gap-2">
            <button type="button" class="btn-secondary grow px-2 text-sm" :disabled="busy" @click="confirming = false">取消</button>
            <button type="button" class="btn-primary grow px-2 text-sm" :disabled="busy || beans < item.price"
              @click="submit('buy')">確認購買並擺放</button>
          </div>
        </div>
        <div v-else class="flex flex-wrap items-center justify-between gap-2 p-3 sm:px-5">
          <div aria-live="polite">
            <h4 class="font-black">{{ item.name }} <span class="text-xs font-medium text-gray-600">· {{ positions[item.slot] }}</span></h4>
            <p class="mt-0.5 text-xs font-bold sm:text-sm" :class="shortfall ? 'text-primary-700' : 'text-accent-mint'">
              {{ status }}
            </p>
          </div>
          <button v-if="owned" type="button" class="btn-secondary px-3 text-sm" :disabled="busy" @click="submit(placed ? 'remove' : 'place')">
            {{ placed ? '取下裝飾' : replacing ? '替換裝飾' : '擺放裝飾' }}
          </button>
          <button v-else-if="shortfall" type="button" class="btn-secondary px-3 text-sm" @click="emit('close')">回莊園賺豆</button>
          <button v-else type="button" class="btn-primary px-3 text-sm" :disabled="busy" @click="confirming = true">
            購買 · {{ item.price }} 顆
          </button>
        </div>
      </template>
      <div v-else class="p-4 text-center">
        <h4 class="font-black">挑選第一件莊園裝飾</h4>
        <p class="my-2 text-sm text-gray-600">用收成的咖啡豆買裝飾，隨時都能換回來。</p>
        <button type="button" class="btn-primary text-sm" @click="emit('shop')">逛咖啡豆商店</button>
      </div>
    </div>
    <template v-if="items.length">
      <div class="mb-2 mt-2 flex items-center justify-between sm:mt-4">
        <h4 class="text-sm font-extrabold sm:text-base">{{ inventory ? '我的收藏' : '挑選裝飾' }} · {{ items.length }} 件</h4>
        <span class="text-xs font-medium text-gray-600">{{ inventory ? '每個位置可擺一件' : '點選預覽，確認後才扣豆' }}</span>
      </div>
      <div class="grid grid-cols-4 gap-1.5 sm:gap-3">
        <button v-for="id in items" :key="id" :aria-pressed="selected === id" :disabled="busy" type="button"
          class="group flex min-w-0 flex-col items-center rounded-xl border py-1.5 text-xs font-bold sm:rounded-2xl sm:py-2 sm:text-sm"
          :class="selected === id ? 'border-[#c95820] bg-[#fff2d9] ring-1 ring-[#c95820]' : 'border-[#ebdfd3] bg-white hover:border-[#d58c5b]'"
          @click="select(id)">
          <svg class="w-11 max-w-full transition-transform group-hover:-translate-y-0.5 sm:w-16" viewBox="0 0 100 100" aria-hidden="true">
            <FarmOrnament :item="id" />
          </svg>
          {{ decorCatalog[id].name }}
          <span v-if="decor.owned.includes(id)" class="mt-0.5 text-xs text-accent-mint">
            {{ decor.placed[decorCatalog[id].slot] === id ? '擺放中' : '已收藏' }}
          </span>
          <span v-else class="mt-0.5 flex items-center gap-0.5 text-xs text-primary-700">
            <UiIcon name="bean" class="size-3.5" />{{ decorCatalog[id].price }} 顆
          </span>
        </button>
      </div>
      <p class="mt-3 text-xs leading-relaxed text-gray-600 sm:text-sm">
        裝飾只改變外觀。購買後永久收藏，可免費替換或取下，原有裝飾會保留。
      </p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { decorCatalog, decorIds, positions, type DecorAction, type DecorId, type FarmDecor } from '../../../shared/farmDecor';
import FarmLandscape from './FarmLandscape.vue';
import FarmOrnament from './FarmOrnament.vue';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ inventory: boolean; decor: FarmDecor; beans: number; level: number; busy: boolean }>();
const emit = defineEmits<{ decorate: [action: DecorAction, item: DecorId]; shop: []; close: [] }>();
const items = computed(() => props.inventory ? props.decor.owned : decorIds);
const selected = ref<DecorId | undefined>(props.inventory
  ? Object.values(props.decor.placed)[0] ?? items.value[0]
  : decorIds.find(id => !props.decor.owned.includes(id)) ?? decorIds[0]);
const stage = ref<HTMLDivElement>();
const confirming = ref(false);
const message = ref('');
const item = computed(() => selected.value && decorCatalog[selected.value]);
const owned = computed(() => selected.value && props.decor.owned.includes(selected.value));
const current = computed(() => item.value && props.decor.placed[item.value.slot]);
const placed = computed(() => !!selected.value && current.value === selected.value);
const replacing = computed(() => !placed.value && current.value);
const shortfall = computed(() => !owned.value && item.value && Math.max(0, item.value.price - props.beans));
const preview = ref(!placed.value && !props.inventory);
const layout = computed(() => preview.value && item.value
  ? { ...props.decor.placed, [item.value.slot]: selected.value } : props.decor.placed);
const status = computed(() => {
  if (message.value) return message.value;
  if (shortfall.value) return '還差 ' + shortfall.value + ' 顆咖啡豆';
  if (placed.value) return '擺放中';
  if (replacing.value) return '將替換' + decorCatalog[replacing.value].name;
  return owned.value ? '已收藏 · 免費擺放' : '購買後自動擺放';
});

function select(id: DecorId) {
  confirming.value = false;
  message.value = '';
  selected.value = id;
  preview.value = !placed.value;
  stage.value?.scrollIntoView({ block: 'nearest' });
}

function submit(action: DecorAction) {
  confirming.value = false;
  if (selected.value) emit('decorate', action, selected.value);
}

watch(() => props.decor, (next, previous) => {
  confirming.value = false;
  const id = selected.value;
  if (!id || !item.value) return;
  const slot = item.value.slot;
  if (next.placed[slot] === previous.placed[slot]) return;
  preview.value = false;
  message.value = placed.value ? previous.owned.includes(id) ? '已擺放' : '已購買並擺放' : '已取下，保留在收藏';
});
</script>
