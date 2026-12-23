<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';
import { LULLABY } from '../../../engine/story/content/puzzles';
import { useKeys } from '../../composables/useKeys';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import MenuButton from '../MenuButton.vue';
import PuzzleFrame from './PuzzleFrame.vue';

type Bell = 1 | 2 | 3 | 4;
const BEAT_MS = 620;
const session = useSession();
const settings = useSettings();
const { t } = settings;
const rung = ref<number[]>([]);
/** The bell that is sounding, and whether the box or the player rang it. */
const lit = ref<{ bell: number; own: boolean } | null>(null);
let timers: number[] = [];

function sound(bell: Bell, own: boolean): void {
  session.game?.audio.play(`note${bell}`, undefined, 0.9);
  lit.value = { bell, own };
}
function quiet(): void {
  timers.forEach(clearTimeout);
  timers = [];
  lit.value = null;
}
function play(): void {
  quiet();
  rung.value = [];
  LULLABY.forEach((bell, i) => {
    timers.push(window.setTimeout(() => sound(bell, false), i * BEAT_MS), window.setTimeout(() => (lit.value = null), i * BEAT_MS + BEAT_MS * 0.75));
  });
}
function ring(bell: Bell): void {
  quiet();
  sound(bell, true);
  timers.push(window.setTimeout(() => (lit.value = null), 260));
  rung.value = [...rung.value, bell];
  if (rung.value.length < LULLABY.length) return;
  const order = rung.value;
  // Let the last note be heard before the answer comes.
  timers.push(window.setTimeout(() => {
    if (!session.game?.story?.solve({ id: 'bells', order })) rung.value = [];
  }, 500));
}
const glowing = (bell: number): boolean => lit.value?.bell === bell && (lit.value.own || settings.values.soundCues);

useKeys((code) => {
  const digit = /^Digit([1-4])$/.exec(code);
  if (digit) ring(Number(digit[1]) as Bell);
});
onBeforeUnmount(quiet);
</script>

<template>
  <PuzzleFrame :title="t('puzzle.bells.title')">
    <p class="text-ash">{{ t('puzzle.bells.hint') }}</p>
    <div class="grid grid-cols-4 gap-3">
      <button
        v-for="bell in [1, 2, 3, 4] as const" :key="bell" type="button" class="grid touch-manipulation place-items-center gap-2 border border-bone/20 bg-night/60 py-5 hover:border-bone/50 short:py-3"
        :aria-label="`${t('puzzle.bells.bell')} ${bell}`" @click="ring(bell)"
      >
        <span class="bell" :class="{ glowing: glowing(bell) }" />
        <span class="text-lg tabular-nums">{{ bell }}</span>
      </button>
    </div>
    <div class="flex justify-center gap-3" :aria-label="`${rung.length} / ${LULLABY.length}`" role="img">
      <span v-for="(_, i) in LULLABY" :key="i" class="size-2.5 rounded-full border border-bone/50" :class="i < rung.length && 'border-signal bg-signal'" />
    </div>
    <template #actions>
      <MenuButton @click="play">{{ t('puzzle.bells.play') }}</MenuButton>
      <MenuButton :disabled="rung.length === 0" @click="rung = []">{{ t('puzzle.bells.clear') }}</MenuButton>
    </template>
  </PuzzleFrame>
</template>

<style scoped>
.bell {
  width: clamp(2.6rem, 9vmin, 4.2rem);
  aspect-ratio: 1;
  border-radius: 50%;
  border: 4px solid #8c8a84;
  background: radial-gradient(circle at 35% 30%, #c8443a, #6d1512 60%, #3a0a08);
  box-shadow: inset 0 -4px 8px rgb(0 0 0 / 0.5), 0 3px 8px rgb(0 0 0 / 0.7);
  transition: filter 0.12s, box-shadow 0.12s;
}
.bell.glowing {
  filter: brightness(1.9);
  box-shadow: 0 0 34px #ff5a44;
}
</style>
