<script setup lang="ts">
import { computed } from 'vue';
import { objectiveKey, promptKey } from '../i18n/messages';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

const session = useSession();
const settings = useSettings();
const { t } = settings;
// The high tier draws its own vignette in the film pass.
const vignette = computed(() => (settings.values.quality, !session.game?.quality.postProcessing));
const breaking = computed(() => session.sanity < 35);
</script>

<template>
  <div class="pointer-events-none fixed inset-0 z-10">
    <div v-if="vignette" class="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgb(0_0_0/0.62)_100%)]" />
    <!-- Edges close in as the mind goes. -->
    <div class="absolute inset-0 transition-opacity duration-1000" :style="{ opacity: Math.max(0, 0.75 - session.sanity / 60) }" style="box-shadow: inset 0 0 22vmin rgb(70 0 0 / 0.75)" />

    <div class="text-lift absolute top-[max(1rem,env(safe-area-inset-top))] left-[max(1.25rem,env(safe-area-inset-left))] max-w-[min(24rem,56vw)]">
      <Transition name="fade" mode="out-in">
        <p v-if="session.objective" :key="session.objective" class="text-pretty text-bone/85 short:text-sm">{{ t(objectiveKey(session.objective)) }}</p>
      </Transition>
      <div
        class="mt-2 h-0.5 w-28 bg-bone/15" role="meter" :aria-label="t('hud.mind')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="session.sanity"
        :class="breaking && 'animate-pulse'"
      >
        <div class="h-full transition-[width,background-color] duration-700" :class="breaking ? 'bg-signal' : 'bg-bone/70'" :style="{ width: `${session.sanity}%` }" />
      </div>
    </div>

    <div
      v-if="!session.player.hidden"
      class="absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full transition-[background-color,scale] duration-150"
      :class="session.prompt ? 'scale-150 bg-signal' : 'bg-bone/70'"
    />
    <Transition name="fade">
      <p v-if="session.prompt" data-testid="prompt" class="text-lift absolute top-[calc(50%+1.5rem)] left-1/2 flex -translate-x-1/2 items-center gap-2.5 whitespace-nowrap">
        <kbd v-if="session.inputMode === 'desktop'" class="grid size-7 place-items-center rounded-sm border border-bone/60 font-serif text-sm">E</kbd>
        {{ t(promptKey(session.prompt)) }}
      </p>
    </Transition>
  </div>
</template>
