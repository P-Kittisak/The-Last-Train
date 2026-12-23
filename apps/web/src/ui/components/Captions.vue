<script setup lang="ts">
import { chapterKeys, lineKey, noticeKey, speakerKey } from '../i18n/messages';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

/** Words over the picture: chapter names, what is said, and what is noticed. */
const session = useSession();
const { t } = useSettings();
</script>

<template>
  <div class="pointer-events-none fixed inset-0 z-30">
    <Transition name="card">
      <div v-if="session.card && session.phase === 'playing'" class="text-lift absolute inset-x-0 top-[24%] text-center short:top-[14%]">
        <p class="text-ash">{{ t(chapterKeys(session.card).number) }}</p>
        <p class="mt-1 text-4xl font-bold short:text-3xl">{{ t(chapterKeys(session.card).name) }}</p>
        <span class="mx-auto mt-4 block h-px w-24 bg-signal" />
      </div>
    </Transition>
    <div class="absolute inset-x-0 bottom-[max(12%,env(safe-area-inset-bottom))] mx-auto flex w-max max-w-[min(36rem,56vw)] flex-col items-center gap-3 text-center portrait:bottom-[30%] portrait:max-w-[86vw]">
      <Transition name="fade">
        <p v-if="session.notice" :key="session.notice" role="status" class="text-lift text-balance text-bone/90 italic">{{ t(noticeKey(session.notice)) }}</p>
      </Transition>
      <Transition name="fade">
        <p v-if="session.subtitle && !session.modal" :key="session.subtitle.line" aria-live="polite" class="text-lift text-lg text-balance short:text-base">
          <span class="text-signal">{{ t(speakerKey(session.subtitle.speaker)) }}</span> {{ t(lineKey(session.subtitle.line)) }}
        </p>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.card-enter-active,
.card-leave-active {
  transition: opacity 1.1s ease, letter-spacing 4s ease-out;
}
.card-enter-from,
.card-leave-to {
  opacity: 0;
}
</style>
