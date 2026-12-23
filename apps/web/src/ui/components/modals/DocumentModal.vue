<script setup lang="ts">
import type { DocumentId } from '../../../engine/story/ids';
import { useKeys } from '../../composables/useKeys';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import DocumentSheet from '../DocumentSheet.vue';
import MenuButton from '../MenuButton.vue';

defineProps<{ id: DocumentId; isNew: boolean }>();
const session = useSession();
const { t } = useSettings();
const close = (): void => session.game?.story?.closeModal();
useKeys((code, event) => {
  if (code !== 'Escape' && code !== 'KeyE') return;
  event.preventDefault();
  close();
});
</script>

<template>
  <section class="safe-area fixed inset-0 overflow-y-auto bg-night/75" role="dialog" aria-modal="true" @click.self="close">
    <div class="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-4 py-2" @click.self="close">
      <p v-if="isNew" class="text-sm text-signal">{{ t('common.new') }}</p>
      <DocumentSheet :id="id" />
      <MenuButton autofocus @click="close">{{ t('common.close') }}</MenuButton>
    </div>
  </section>
</template>
