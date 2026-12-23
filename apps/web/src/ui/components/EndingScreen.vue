<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { DOCUMENT_IDS } from '../../engine/story/ids';
import { duration } from '../composables/format';
import { endingKeys } from '../i18n/messages';
import type { Journey } from '../stores/session';
import { useSettings } from '../stores/settings';
import MenuButton from './MenuButton.vue';

const props = defineProps<{ journey: Journey }>();
const router = useRouter();
const { t } = useSettings();
const paragraphs = computed(() => t(endingKeys(props.journey.ending).text).split('\n\n'));
const facts = computed(() => [
  [t('ending.time'), duration(props.journey.playSeconds)],
  [t('ending.found'), `${props.journey.documents} / ${DOCUMENT_IDS.length}`],
  [t('ending.caught'), String(props.journey.timesCaught)],
] as const);
/** The good morning is the only one that brightens the page. */
const dawn = computed(() => props.journey.ending === 'true');
</script>

<template>
  <section class="safe-area fixed inset-0 z-30 overflow-y-auto" :class="dawn ? 'dawn' : 'bg-night'">
    <div class="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-6 py-6">
      <header>
        <p class="text-ash">{{ t('ending.title') }}</p>
        <h1 class="mt-1 text-4xl font-bold text-balance" :class="!dawn && 'text-signal'">{{ t(endingKeys(journey.ending).title) }}</h1>
      </header>
      <p v-for="(text, i) in paragraphs" :key="i" class="part text-lg leading-relaxed" :style="{ animationDelay: `${0.6 + i * 1.4}s` }">{{ text }}</p>
      <dl class="flex flex-wrap gap-x-10 gap-y-2 border-t border-bone/15 pt-4">
        <div v-for="[label, value] in facts" :key="label"><dt class="text-sm text-ash">{{ label }}</dt><dd class="text-lg tabular-nums">{{ value }}</dd></div>
      </dl>
      <nav class="flex flex-col items-start">
        <MenuButton @click="router.push('/')">{{ t('ending.again') }}</MenuButton>
        <MenuButton @click="router.push('/chapters')">{{ t('ending.chapters') }}</MenuButton>
      </nav>
    </div>
  </section>
</template>

<style scoped>
.dawn {
  background: linear-gradient(#0c1420, #2a2f3d 45%, #6b4a40 85%, #9a6a4a);
}
.part {
  animation: part 1.6s ease-out both;
}
@keyframes part {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .part {
    animation: none;
  }
}
</style>
