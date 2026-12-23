<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import MenuButton from '../MenuButton.vue';
import Stepper from '../Stepper.vue';
import PuzzleFrame from './PuzzleFrame.vue';

const session = useSession();
const { t } = useSettings();
/** It stopped at midnight, like every clock on this line. */
const hour = ref(12);
const minute = ref(0);
const face = useTemplateRef<SVGSVGElement>('face');
const hourAngle = computed(() => ((hour.value % 12) + minute.value / 60) * 30);
const minuteAngle = computed(() => minute.value * 6);
let dragging: 'hour' | 'minute' | null = null;

function point(e: PointerEvent): { angle: number; reach: number } {
  const box = face.value!.getBoundingClientRect();
  const x = e.clientX - box.left - box.width / 2;
  const y = e.clientY - box.top - box.height / 2;
  return { angle: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360, reach: Math.hypot(x, y) / (box.width / 2) };
}
function turn(e: PointerEvent): void {
  if (!dragging) return;
  const { angle } = point(e);
  if (dragging === 'minute') minute.value = Math.round(angle / 6) % 60;
  else hour.value = Math.floor(((angle - minute.value / 2 + 375) % 360) / 30) || 12;
}
/** Takes the hand that lies nearest to the finger. */
function grab(e: PointerEvent): void {
  const { angle, reach } = point(e);
  const off = (to: number): number => Math.abs(((angle - to + 540) % 360) - 180);
  dragging = reach < 0.58 && off(hourAngle.value) <= off(minuteAngle.value) ? 'hour' : 'minute';
  face.value!.setPointerCapture(e.pointerId);
  turn(e);
}
const set = (): void => void session.game?.story?.solve({ id: 'clock', hour: hour.value, minute: minute.value });
</script>

<template>
  <PuzzleFrame :title="t('puzzle.clock.title')">
    <div class="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 short:flex-nowrap">
      <svg
        ref="face" viewBox="-100 -100 200 200" class="w-[min(18rem,48vh)] cursor-grab touch-none drop-shadow-2xl active:cursor-grabbing" aria-hidden="true"
        @pointerdown="grab" @pointermove="turn" @pointerup="dragging = null" @pointercancel="dragging = null"
      >
        <defs>
          <radialGradient id="dial"><stop offset="0.5" stop-color="#d9cfb4" /><stop offset="1" stop-color="#8d7d5a" /></radialGradient>
          <linearGradient id="rim" x2="1" y2="1"><stop stop-color="#6d4426" /><stop offset="0.5" stop-color="#2c1a0e" /><stop offset="1" stop-color="#583620" /></linearGradient>
        </defs>
        <circle r="98" fill="url(#rim)" /><circle r="86" fill="url(#dial)" stroke="#1d120a" stroke-width="1.5" />
        <g stroke="#2a2018"><line v-for="i in 60" :key="i" :transform="`rotate(${i * 6})`" y1="-82" :y2="i % 5 ? -79 : -75" :stroke-width="i % 5 ? 0.8 : 2" /></g>
        <text
          v-for="(roman, i) in ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']" :key="roman" :transform="`rotate(${i * 30}) translate(0 -62)`"
          text-anchor="middle" dominant-baseline="middle" font-size="13" font-weight="700" fill="#2a2018" class="select-none"
        >{{ roman }}</text>
        <path :transform="`rotate(${hourAngle})`" d="M-2.6 12L-3.4 -30L0 -46L3.4 -30L2.6 12Z" fill="#1a130d" />
        <path :transform="`rotate(${minuteAngle})`" d="M-1.8 14L-2.2 -58L0 -74L2.2 -58L1.8 14Z" fill="#1a130d" />
        <circle r="5" fill="#8a6a34" stroke="#1a130d" />
      </svg>
      <div class="flex gap-4">
        <Stepper v-model="hour" :label="t('puzzle.clock.hour')" :min="1" :max="12" />
        <Stepper v-model="minute" :label="t('puzzle.clock.minute')" :min="0" :max="59" :pad="2" />
      </div>
    </div>
    <template #actions><MenuButton @click="set">{{ t('puzzle.clock.set') }}</MenuButton></template>
  </PuzzleFrame>
</template>
