<script setup lang="ts">
import { ChevronDown, ChevronUp } from '@lucide/vue';
import { onBeforeUnmount } from 'vue';

const props = defineProps<{ label: string; min: number; max: number; pad?: number }>();
const value = defineModel<number>({ required: true });
let timer = 0;

function step(by: number): void {
  const span = props.max - props.min + 1;
  value.value = props.min + ((((value.value - props.min + by) % span) + span) % span);
}
/** Holding the button keeps counting, faster after a moment. */
function hold(by: number): void {
  step(by);
  const again = (delay: number): void => {
    timer = window.setTimeout(() => {
      step(by);
      again(70);
    }, delay);
  };
  again(420);
}
const release = (): void => clearTimeout(timer);
onBeforeUnmount(release);
</script>

<template>
  <div
    class="flex flex-col items-center" role="spinbutton" tabindex="0" :aria-label="label" :aria-valuenow="value" :aria-valuemin="min" :aria-valuemax="max"
    @keydown.up.prevent="step(1)" @keydown.down.prevent="step(-1)"
  >
    <button type="button" tabindex="-1" class="grid h-10 w-16 touch-none place-items-center hover:text-signal" aria-hidden="true" @pointerdown="hold(1)" @pointerup="release" @pointerleave="release"><ChevronUp :size="22" /></button>
    <span class="text-3xl leading-tight tabular-nums">{{ String(value).padStart(pad ?? 1, '0') }}</span>
    <button type="button" tabindex="-1" class="grid h-10 w-16 touch-none place-items-center hover:text-signal" aria-hidden="true" @pointerdown="hold(-1)" @pointerup="release" @pointerleave="release"><ChevronDown :size="22" /></button>
    <span class="text-sm text-ash">{{ label }}</span>
  </div>
</template>
