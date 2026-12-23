<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue';
import type { Modal } from '../../../engine/story/Story';
import { useKeys } from '../../composables/useKeys';
import { lineKey, replyKey, speakerKey } from '../../i18n/messages';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import MenuButton from '../MenuButton.vue';

const props = defineProps<{ modal: Extract<Modal, { kind: 'dialogue' }> }>();
const session = useSession();
const { t } = useSettings();
const box = useTemplateRef('box');
const answers = computed(() => (props.modal.replies.length ? props.modal.replies.map((r) => t(replyKey(r.id))) : [t('common.next')]));
const reply = (index: number): void => session.game?.story?.reply(index);

watch(() => props.modal, () => nextTick(() => box.value?.querySelector('button')?.focus({ preventScroll: true })), { immediate: true });

useKeys((code, event) => {
  const digit = /^Digit([1-9])$/.exec(code);
  if (digit) reply(Number(digit[1]) - 1);
  else if (code === 'KeyE' && props.modal.replies.length === 0) reply(0);
  else if (code === 'Escape' || code === 'KeyP') session.game?.pause();
  else return;
  event.preventDefault();
});
</script>

<template>
  <section ref="box" class="safe-area fixed inset-x-0 bottom-0 bg-linear-to-t from-night via-night/90 to-transparent pt-24 short:pt-12" role="dialog" :aria-label="t(speakerKey(modal.speaker))">
    <div class="mx-auto flex max-w-2xl flex-col gap-3 pb-[2vh]">
      <p class="text-sm text-signal">{{ t(speakerKey(modal.speaker)) }}</p>
      <p :key="modal.line" class="line text-xl leading-relaxed text-pretty short:text-lg" aria-live="polite">{{ t(lineKey(modal.line)) }}</p>
      <div class="mt-1 flex flex-col items-start short:flex-row short:flex-wrap short:gap-x-6">
        <MenuButton v-for="(answer, i) in answers" :key="answer" @click="reply(i)">{{ answer }}</MenuButton>
      </div>
    </div>
  </section>
</template>

<style scoped>
.line {
  animation: speak 0.45s ease-out;
}
@keyframes speak {
  from {
    opacity: 0;
  }
}
</style>
