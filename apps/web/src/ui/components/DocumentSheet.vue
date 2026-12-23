<script setup lang="ts">
import type { DocumentId } from '../../engine/story/ids';
import { PAPER_TITLES } from '../../engine/world/papers';
import { documentKeys } from '../i18n/messages';
import { useSettings } from '../stores/settings';

defineProps<{ id: DocumentId }>();
const { t } = useSettings();
</script>

<template>
  <article class="sheet" :style="{ '--paper': PAPER_TITLES[id].paper, color: PAPER_TITLES[id].ink }">
    <h2 class="border-b border-current/40 pb-2 text-xl font-bold text-balance">{{ t(documentKeys(id).title) }}</h2>
    <p class="mt-4 whitespace-pre-line">{{ t(documentKeys(id).body) }}</p>
  </article>
</template>

<style scoped>
.sheet {
  padding: clamp(1.25rem, 4vmin, 2.75rem);
  line-height: 1.75;
  /* Foxing, a fold, and light falling off towards the edges. */
  background:
    radial-gradient(ellipse at 82% 12%, rgb(92 58 22 / 0.22), transparent 34%), radial-gradient(ellipse at 8% 88%, rgb(92 58 22 / 0.28), transparent 38%),
    linear-gradient(90deg, transparent 49.7%, rgb(0 0 0 / 0.09) 50%, rgb(255 255 255 / 0.09) 50.3%, transparent 51%), var(--paper);
  box-shadow: inset 0 0 70px rgb(60 34 10 / 0.4), 0 22px 60px rgb(0 0 0 / 0.75);
}
</style>
