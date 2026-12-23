<script setup lang="ts">
import { computed } from 'vue';
import { loadingKey } from '../i18n/messages';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

const session = useSession();
const { t } = useSettings();
const percent = computed(() => Math.round(session.progress.ratio * 100));
</script>

<template>
  <section class="safe-area fixed inset-0 z-30 flex flex-col items-center justify-center gap-6 bg-night">
    <!-- Every clock on this line stops at midnight; the bar arrives as it does. -->
    <p class="text-4xl tabular-nums tracking-wide" aria-hidden="true">23:59</p>
    <div class="w-full max-w-xs">
      <div
        role="progressbar"
        :aria-label="t('loading.title')"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="percent"
        class="h-px w-full bg-bone/20"
      >
        <div class="h-px bg-signal transition-[width] duration-200" :style="{ width: `${percent}%` }" />
      </div>
      <p class="mt-3 text-center text-sm text-ash">{{ t(loadingKey(session.progress.step)) }}</p>
    </div>
  </section>
</template>
