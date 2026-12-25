<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue';
import { asset } from '../../engine/core/assets';
import { useKeys } from '../composables/useKeys';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import { cueAt, markTrailerSeen, TRAILER_FILE } from '../trailer';
import MenuButton from './MenuButton.vue';

/** `offer` asks first: browsers only allow sound after a press, and nobody should be screamed at unasked. */
const props = defineProps<{ offer: boolean }>();
const emit = defineEmits<{ close: [] }>();
const session = useSession();
const { t, values } = useSettings();
const video = useTemplateRef('video');
const screen = useTemplateRef('screen');
const state = ref<'offer' | 'playing' | 'failed'>(props.offer ? 'offer' : 'playing');
const cue = shallowRef<ReturnType<typeof cueAt>>(null);
let frame = 0;

function follow(): void {
  cue.value = cueAt(video.value?.currentTime ?? 0);
  frame = requestAnimationFrame(follow);
}

async function play(): Promise<void> {
  state.value = 'playing';
  markTrailerSeen();
  const film = video.value!;
  film.volume = values.volume;
  // Keys stay with this screen, but no button wears a frame for the whole film.
  screen.value?.focus({ preventScroll: true });
  try {
    await film.play();
  } catch (error) {
    // Closed or hidden before it began.
    if ((error as DOMException).name === 'AbortError') return;
    state.value = (error as DOMException).name === 'NotAllowedError' ? 'offer' : 'failed';
  }
}

function close(): void {
  markTrailerSeen();
  emit('close');
}

function onVisibility(): void {
  if (state.value !== 'playing') return;
  if (document.hidden) video.value?.pause();
  else void play();
}

useKeys((code) => code === 'Escape' && close());
onMounted(() => {
  if (session.game) session.game.covered = true;
  document.addEventListener('visibilitychange', onVisibility);
  follow();
  if (!props.offer) void play();
});
onBeforeUnmount(() => {
  if (session.game) session.game.covered = false;
  document.removeEventListener('visibilitychange', onVisibility);
  cancelAnimationFrame(frame);
  // Otherwise the rest of the film is still downloaded.
  video.value?.removeAttribute('src');
  video.value?.load();
});
</script>

<template>
  <section ref="screen" tabindex="-1" class="fixed inset-0 z-30 bg-black outline-none" role="dialog" aria-modal="true" :aria-label="t('menu.trailer')">
    <video
      ref="video"
      :src="asset(TRAILER_FILE)"
      :preload="offer ? 'metadata' : 'auto'"
      playsinline
      disablepictureinpicture
      class="size-full object-contain"
      :class="{ invisible: state !== 'playing' }"
      @ended="close"
      @error="state = 'failed'"
    />

    <div v-if="state === 'playing'" class="pointer-events-none absolute inset-0 text-center" aria-live="polite">
      <!-- Words must also be readable over shining rails. -->
      <Transition name="fade">
        <div v-if="cue?.look === 'line'" class="absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-black/85 to-transparent portrait:hidden" />
      </Transition>
      <Transition name="fade">
        <div v-if="cue?.look === 'title'" class="absolute inset-0 flex items-center justify-center gap-5 sm:gap-8">
          <span lang="ja" class="text-lift text-6xl leading-none font-bold text-signal [writing-mode:vertical-rl] sm:text-8xl short:text-6xl" aria-hidden="true">終電</span>
          <span lang="en" class="text-lift text-left text-5xl leading-[1.05] font-bold sm:text-8xl short:text-6xl">The Last<br />Train</span>
        </div>
        <p
          v-else-if="cue && cue.show !== 'title'"
          :key="cue.show"
          class="text-lift absolute inset-x-[8vw] text-xl text-balance sm:text-3xl short:text-xl"
          :class="cue.look === 'alone' ? 'top-1/2 -translate-y-1/2' : 'bottom-[max(14%,4rem)] portrait:bottom-[24%]'"
        >
          {{ t(cue.show) }}
        </p>
      </Transition>
    </div>

    <div v-else class="safe-area absolute inset-0 flex flex-col items-center justify-center gap-6 overflow-y-auto text-center">
      <template v-if="state === 'offer'">
        <h1 class="text-2xl">{{ t('trailer.title') }}</h1>
        <p class="max-w-sm text-balance text-ash">{{ t('trailer.warning') }}</p>
        <nav class="flex flex-col items-start">
          <MenuButton autofocus @click="play">{{ t('trailer.play') }}</MenuButton>
          <MenuButton @click="close">{{ t('trailer.skip') }}</MenuButton>
        </nav>
      </template>
      <template v-else>
        <p role="alert" class="max-w-sm text-balance">{{ t('trailer.error') }}</p>
        <MenuButton autofocus @click="close">{{ t('common.back') }}</MenuButton>
      </template>
    </div>

    <button
      v-if="state === 'playing'"
      type="button"
      class="text-lift absolute right-[max(1.25rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] min-h-11 min-w-11 px-3 text-bone/70 hover:text-bone focus-visible:text-bone"
      @click="close"
    >
      {{ t('trailer.skip') }}
    </button>
  </section>
</template>
