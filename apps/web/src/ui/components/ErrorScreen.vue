<script setup lang="ts">
import type { GameEvents } from '../../engine/core/types';
import { errorKey } from '../i18n/messages';
import { useSettings } from '../stores/settings';
import MenuButton from './MenuButton.vue';

defineProps<{ reason: GameEvents['error'] }>();
const { t } = useSettings();
const reload = (): void => location.reload();
</script>

<template>
  <section role="alert" class="safe-area fixed inset-0 z-50 flex flex-col items-start justify-center gap-5 bg-night/95 sm:pl-[12vw]">
    <h1 class="text-2xl">{{ t('error.title') }}</h1>
    <p class="max-w-prose text-ash">{{ t(errorKey(reason)) }}</p>
    <MenuButton @click="reload">{{ t('error.reload') }}</MenuButton>
  </section>
</template>
