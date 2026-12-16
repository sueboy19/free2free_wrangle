<template>
  <section aria-label="雙人咖啡樹">
    <div class="flex flex-wrap items-center justify-between gap-1">
      <h3 class="flex items-center gap-2 font-extrabold text-[#205f47]">
        <UiIcon name="sprout" />雙人咖啡樹
        <span v-if="grove" class="text-sm font-medium">· {{ activeCount }} 位好友</span>
      </h3>
      <button class="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-gray-600" type="button" :disabled="loading || saving" @click="reload()">
        <UiIcon name="refresh" class="size-4" :class="{ 'animate-spin': loading }" />更新
      </button>
    </div>
    <p v-if="failure" class="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800" role="alert">{{ failure }}</p>
    <p v-if="message" class="mb-3 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900" role="status">{{ message }}</p>
    <p v-if="!grove && loading" class="py-8 text-center text-sm" role="status">載入咖啡樹中…</p>
    <template v-if="grove">
      <div v-if="chosen && !friend" class="space-y-3 rounded-2xl bg-gray-100 p-5 text-center">
        <p>目前無法與這位夥伴互動。請確認見面時間已過，且揪團已完成。</p>
        <button type="button" class="btn-secondary" @click="chosen = 0; display(grove)">查看夥伴清單</button>
      </div>
      <div v-else-if="!friends.length" class="rounded-2xl bg-[#e7f4e5] p-5 text-center">
        <FriendTreeArt class="mx-auto w-40" :points="80" />
        <h4 class="mt-2 text-lg font-black">一起喝咖啡，種下第一棵樹</h4>
        <p class="mx-auto my-3 max-w-sm text-sm leading-relaxed text-gray-700">主揪和核准的夥伴都確認見面後，就能互邀成為好友。雙方同意後才能一起種樹。</p>
        <router-link class="btn-primary text-sm" to="/matches">去找咖啡夥伴 <UiIcon name="arrow" /></router-link>
      </div>
      <template v-else-if="friend">
        <label v-if="friends.length > 1" class="mb-3 block">
          <span class="sr-only">切換咖啡夥伴</span>
          <select v-model="chosen" class="input text-sm font-semibold" :disabled="saving" @change="resetTools">
            <option v-for="p in friends" :key="p.id" :value="p.id">{{ p.name }} · {{ label(p) }}</option>
          </select>
        </label>
        <div class="rounded-2xl bg-[#e7f4e5] p-4 sm:p-5">
          <div class="flex items-center gap-3 sm:gap-5">
            <FriendTreeArt class="w-[36%] max-w-48 shrink-0" :points="tree?.points ?? 0"
              :watered="tree?.watered" :partner-watered="tree?.partnerWatered" :ripe="!!tree?.beans" />
            <div class="min-w-0 grow">
              <h4 class="break-words text-lg font-black text-[#224935] sm:text-xl">我和{{ friend.name }}</h4>
              <p class="mt-1 text-xs leading-relaxed text-gray-700 sm:text-sm">相識第 {{ togetherDays }} 天 · 一起完成 {{ friend.meetings }} 團</p>
              <template v-if="tree">
                <div class="mt-3 flex flex-wrap items-center justify-between gap-1 text-sm font-extrabold text-[#255e40]">
                  <span>Lv.{{ Math.floor(tree.points / treeRules.cycle) + 1 }}</span>
                  <span>{{ progress }} / {{ treeRules.cycle }}</span>
                </div>
                <div class="my-1.5 h-2.5 overflow-hidden rounded-full bg-white">
                  <div class="h-full rounded-full bg-[#428753] transition-all" :style="{ width: progress * 100 / treeRules.cycle + '%' }" />
                </div>
                <p class="text-xs text-gray-700 sm:text-sm">再 {{ treeRules.cycle - progress }} 點，兩人各得 {{ treeRules.beans }} 顆豆</p>
              </template>
              <p v-else class="mt-2 text-sm font-semibold text-accent-mint">{{ label(friend) }}</p>
            </div>
          </div>

          <div v-if="tree" class="mt-3">
            <div class="flex flex-wrap justify-between gap-1 text-xs font-semibold text-[#28553e] sm:text-sm">
              <span>我{{ tree.watered ? '已澆水' : '還沒澆水' }}</span>
              <span v-if="tree.watered && tree.partnerWatered">共同澆水 +{{ treeRules.together }}</span>
              <span>好友{{ tree.partnerWatered ? '已澆水' : '還沒澆水' }}</span>
            </div>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <button class="btn-accent bg-[#23654c] px-1 text-sm hover:bg-[#174931] disabled:bg-[#23654c]" type="button"
                :disabled="working || tree.watered" @click="act('water')">
                <UiIcon name="drop" class="size-4" />{{ tree.watered ? '今日已澆水' : '澆水 +' + (tree.partnerWatered ? treeRules.water + treeRules.together : treeRules.water) }}
              </button>
              <button class="btn-primary px-1 text-sm" type="button" :disabled="working || !tree.beans" @click="act('harvest')">
                <UiIcon name="bean" class="size-4" />{{ tree.beans ? '收成 ' + tree.beans + ' 顆' : '果實成長中' }}
              </button>
            </div>
          </div>
          <div v-else class="mt-4">
            <p class="mb-3 text-sm leading-relaxed text-gray-700">接受邀請後，你們會成為好友，能看到彼此的澆水狀態、互送問候和邀約揪團。只有你們能看到這棵樹，雙方都能隨時解除。</p>
            <div v-if="friend.status === 'incoming'" class="flex gap-2">
              <button class="btn-primary grow px-2 text-sm" type="button" :disabled="working" @click="act('accept')">接受並種樹</button>
              <button class="btn-secondary px-3 text-sm" type="button" :disabled="working" @click="act('decline')">婉拒</button>
            </div>
            <button v-else-if="friend.status === 'outgoing'" class="btn-secondary w-full text-sm" type="button" :disabled="working" @click="act('cancel')">撤回邀請</button>
            <button v-else type="button" class="btn-primary w-full text-sm" :disabled="working" @click="act('invite')">
              <UiIcon name="sprout" />邀請一起種樹
            </button>
          </div>
        </div>

        <template v-if="tree">
          <div v-if="tree.greeting" class="mt-3 rounded-xl border border-[#e8dcca] bg-white px-4 py-3 text-sm">
            <p class="text-xs text-gray-600">好友的問候 · {{ tree.greetingDay === grove.day ? '今天' : tree.greetingDay }}</p>
            <p class="mt-1 font-bold">{{ greetings[tree.greeting] }}</p>
          </div>
          <div v-if="tree.shared" class="mt-3 rounded-xl bg-primary-50 p-4 text-sm">
            <p class="font-bold text-primary-800">{{ tree.sharedByMe ? '已送出揪團邀約' : '好友約你再喝一杯' }}</p>
            <p class="mt-1 break-words">{{ tree.shared.title }} · {{ formatMatchTime(tree.shared.match_time) }}</p>
            <div class="mt-2 flex flex-wrap gap-3">
              <router-link class="btn-primary px-3" :to="'/matches/' + tree.shared.id">查看揪團</router-link>
              <button type="button" class="min-h-11 font-bold text-gray-600" :disabled="working" @click="act('dismiss', { matchId: tree.shared.id })">{{ tree.sharedByMe ? '撤回邀約' : '略過邀約' }}</button>
            </div>
          </div>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <button class="btn-secondary px-1 text-sm" type="button" :disabled="working || tree.greeted"
              :aria-expanded="tool === 'greet'" @click="toggle('greet')">
              <UiIcon name="heart" class="size-4 text-primary-600" />{{ tree.greeted ? '今日已問候' : '送個問候' }}
            </button>
            <button class="btn-secondary px-1 text-sm" type="button" :disabled="working || !tree.canShare"
              :aria-expanded="tool === 'share'" @click="toggle('share')">
              <UiIcon name="coffee" class="size-4 text-primary-600" />{{ tree.canShare ? '再約一杯' : tree.shared ? '已有邀約' : '今日已邀約' }}
            </button>
          </div>
          <div v-if="tool === 'greet' && !tree.greeted" class="mt-3 space-y-2">
            <p class="text-sm text-gray-600">選一句話送給好友，每天一次。</p>
            <button v-for="(text, id) in greetings" :key="id" type="button" class="btn-secondary w-full text-sm"
              :disabled="working" @click="act('greet', { greeting: id })">{{ text }}</button>
          </div>
          <div v-if="tool === 'share' && tree.canShare" class="mt-3 space-y-2">
            <p class="text-sm text-gray-600">每棵樹每天可分享一個公開揪團。好友收到邀約後仍需自行報名。</p>
            <template v-if="grove.matches.length">
              <select v-model="matchId" class="input text-sm" aria-label="選擇我的揪團">
                <option :value="null">選擇我的揪團</option>
                <option v-for="m in grove.matches" :key="m.id" :value="m.id">{{ m.title }} · {{ formatMatchTime(m.match_time) }}</option>
              </select>
              <button class="btn-primary w-full text-sm" type="button" :disabled="working || !matchId"
                @click="matchId && act('share', { matchId })">送出揪團邀約</button>
            </template>
            <router-link :to="{ path: '/matches/create', query: { tree_partner: friend.id } }" class="btn-secondary w-full text-sm">
              <UiIcon name="plus" />發起新揪團
            </router-link>
          </div>
        </template>
      </template>

      <details class="mt-3 text-sm leading-relaxed text-gray-600">
        <summary class="cursor-pointer py-3 font-bold">咖啡樹怎麼長大？</summary>
        <p>每天每人可澆水一次，增加 {{ treeRules.water }} 點。同日兩人都澆水再加 {{ treeRules.together }} 點，台灣時間午夜重置。種樹後每次再一起完成揪團加 {{ treeRules.meeting }} 點。</p>
        <p v-if="tree" class="mt-2 font-semibold text-accent-mint">種樹後已一起完成 {{ tree.repeats }} 團，累積 {{ tree.repeats * treeRules.meeting }} 點揪團加成。</p>
        <p class="mt-2">每 {{ treeRules.cycle }} 點升一級，兩人可各自收成 {{ treeRules.beans }} 顆咖啡豆。沒有澆水也不會枯萎，成熟的豆子會保留到收成。</p>
      </details>
      <template v-if="tree">
        <button v-if="tool !== 'remove'" type="button" class="min-h-11 text-sm font-bold text-gray-600" @click="toggle('remove')">解除好友關係</button>
        <div v-else class="mt-2 rounded-xl bg-red-50 p-4 text-sm text-red-900">
          <p>解除後會移除雙方的咖啡樹、未收成的豆子和問候。已領取的豆子保留，只有你能重新邀請對方。</p>
          <div class="mt-3 flex gap-3">
            <button class="btn-secondary text-sm" type="button" @click="tool = null">保留好友</button>
            <button class="btn-danger text-sm" type="button" :disabled="working" @click="act('remove')">確認解除</button>
          </div>
        </div>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useEventListener, useIntervalFn } from '@vueuse/core';
import { useRoute } from 'vue-router';
import ApiService, { ApiError } from '@/services/api';
import { formatMatchTime } from '@/lib/matches';
import { greetings, treeRules, type Grove, type CoffeeFriend, type TreeAction, type TreeInput } from '../../../shared/friendTrees';
import FriendTreeArt from './FriendTreeArt.vue';
import UiIcon from './UiIcon.vue';

const props = defineProps<{ visible: boolean; busy: boolean }>();
const emit = defineEmits<{ harvest: []; summary: [value: { label: string; attention: boolean }] }>();
const route = useRoute();
const grove = ref<Grove>();
const chosen = ref(Number(route.query.friend) || 0);
const matchId = ref<number | null>(Number(route.query.share) || null);
const tool = ref<'greet' | 'share' | 'remove' | null>(matchId.value ? 'share' : null);
const loading = ref(false);
const saving = ref(false);
const working = computed(() => props.busy || loading.value || saving.value);
const message = ref('');
const failure = ref('');
const friends = computed(() => grove.value?.friends ?? []);
const activeCount = computed(() => friends.value.filter(p => p.tree).length);
const friend = computed(() => friends.value.find(p => p.id === chosen.value));
const tree = computed(() => friend.value?.tree);
const progress = computed(() => (tree.value?.points ?? 0) % treeRules.cycle);
const dayNumber = (time: number) => Math.floor((time + 8 * 3_600_000) / 86_400_000);
const togetherDays = computed(() => dayNumber(grove.value!.serverTime) - dayNumber(friend.value!.since) + 1);

function label(p: CoffeeFriend) {
  if (p.status === 'incoming') return '邀請你一起種樹';
  if (p.status === 'outgoing') return '等待對方接受';
  if (!p.tree) return '可以邀請種樹';
  if (p.tree.shared && !p.tree.sharedByMe) return '收到揪團邀約';
  if (p.tree.beans) return '可以收成';
  if (p.tree.greetingDay === grove.value?.day) return '今日收到問候';
  return p.tree.watered ? '今天已澆水' : '等待澆水';
}

function resetTools() {
  tool.value = null;
  matchId.value = null;
  failure.value = message.value = '';
}

function toggle(id: 'greet' | 'share' | 'remove') {
  tool.value = tool.value === id ? null : id;
  message.value = '';
}

function display(data: Grove) {
  const previous = friend.value;
  grove.value = data;
  const incoming = data.friends.filter(p => p.status === 'incoming');
  const invitations = data.friends.filter(p => p.tree?.shared && !p.tree.sharedByMe);
  const ripe = data.friends.filter(p => p.tree?.beans);
  const greeted = data.friends.find(p => p.tree?.greetingDay === data.day);
  const first = incoming[0] || invitations[0] || ripe[0] || greeted || data.friends.find(p => p.tree) || data.friends[0];
  if (!chosen.value && first) chosen.value = first.id;
  if (!friend.value || (previous && previous.generation !== friend.value.generation)) resetTools();
  if (matchId.value && !data.matches.some(m => m.id === matchId.value)) matchId.value = null;
  emit('summary', {
    attention: !!(incoming.length || invitations.length || ripe.length),
    label: incoming.length ? incoming.length + ' 則邀請' : invitations.length ? '收到邀約'
      : ripe.length ? ripe.length + ' 棵可收成' : greeted ? '今日有問候' : activeCount.value ? activeCount.value + ' 位好友'
      : data.friends.length ? '邀請夥伴' : '一起種樹',
  });
}

async function reload() {
  if (saving.value || loading.value) return;
  loading.value = true;
  try {
    display((await ApiService.getTrees()).data.data);
    failure.value = '';
  } catch {
    failure.value = '無法載入雙人咖啡樹，請點「更新」重試。';
  } finally {
    loading.value = false;
  }
}

async function act(action: TreeAction, extra: Partial<TreeInput> = {}) {
  const p = friend.value;
  if (!p || working.value) return;
  saving.value = true;
  message.value = failure.value = '';
  try {
    const { data } = await ApiService.changeTree(p.id, action, { generation: p.generation, ...extra });
    resetTools();
    display(data.data);
    const messages = {
      invite: '已送出種樹邀請。', cancel: '已撤回邀請。', decline: '已婉拒，對方無法再次主動邀請。',
      accept: '你們成為好友了！一起澆水，讓咖啡樹長大。', remove: '已解除好友關係。',
      water: '澆水成功！成長值 +' + ((tree.value?.points ?? 0) - (p.tree?.points ?? 0)),
      harvest: (data.repaid ? '已抵扣 ' + data.repaid + ' 顆，' : '') + '已入帳 ' + data.credited + ' 顆咖啡豆。', greet: '已送出問候。',
      share: '邀約已送到好友的咖啡樹。', dismiss: '已移除邀約。',
    };
    message.value = messages[action];
    if (action === 'harvest') emit('harvest');
  } catch (err) {
    if (err instanceof ApiError && [403, 409].includes(err.status)) {
      saving.value = false;
      await reload();
    }
    failure.value = err instanceof Error ? err.message : '操作失敗，請更新後再試。';
  } finally {
    saving.value = false;
  }
}

onMounted(reload);
watch(() => props.visible, visible => {
  if (visible) void reload();
  else resetTools();
});
useEventListener(document, 'visibilitychange', () => {
  if (!document.hidden) void reload();
});
useIntervalFn(() => {
  if (props.visible && !document.hidden) void reload();
}, 45_000);
</script>
