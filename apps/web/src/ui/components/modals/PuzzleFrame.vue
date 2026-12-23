<script setup lang="ts">
import { useKeys } from '../../composables/useKeys';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import MenuButton from '../MenuButton.vue';

defineProps<{ title: string }>();
const session = useSession();
const { t } = useSettings();
const close = (): void => session.game?.story?.closeModal();
useKeys((code) => code === 'Escape' && close());
</script>

<template>
  <section class="safe-area fixed inset-0 overflow-y-auto bg-night/85" role="dialog" aria-modal="true" :aria-label="title">
    <div class="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-6 py-2 short:gap-3">
      <h1 class="text-2xl short:text-xl">{{ title }}</h1>
      <slot />
      <div class="flex flex-wrap items-center gap-x-8">
        <slot name="actions" />
        <MenuButton @click="close">{{ t('common.close') }}</MenuButton>
      </div>
    </div>
  </section>
</template>
