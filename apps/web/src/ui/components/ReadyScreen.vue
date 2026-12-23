<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

const session = useSession();
const { t } = useSettings();
const button = useTemplateRef('button');
const KEYS = [
  ['W A S D', 'keys.move'],
  [null, 'keys.look'],
  ['Shift', 'keys.sprint'],
  ['C', 'keys.crouch'],
  ['E', 'keys.interact'],
  ['F', 'keys.flashlight'],
  ['Tab', 'keys.inventory'],
  ['Esc / P', 'keys.pause'],
] as const;

onMounted(() => button.value?.focus({ preventScroll: true }));
</script>

<template>
  <button
    ref="button"
    type="button"
    class="safe-area fixed inset-0 z-20 flex flex-col items-center justify-center gap-7 bg-night/70 -outline-offset-4"
    @click="session.game?.play()"
  >
    <span class="text-2xl">{{ t('ready.title') }}</span>
    <span v-if="session.inputMode === 'desktop'" class="grid grid-cols-[auto_auto] gap-x-6 gap-y-1.5 text-left">
      <template v-for="[key, label] in KEYS" :key="label">
        <span class="text-right text-bone">{{ key ?? t('keys.mouse') }}</span>
        <span class="text-ash">{{ t(label) }}</span>
      </template>
    </span>
    <span v-else class="max-w-xs text-center text-ash">{{ t('touch.hint') }}</span>
    <span class="border-b border-signal pb-1">{{ t(session.inputMode === 'desktop' ? 'ready.click' : 'ready.tap') }}</span>
  </button>
</template>
