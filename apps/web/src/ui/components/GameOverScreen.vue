<script setup lang="ts">
import { useRouter } from 'vue-router';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import MenuButton from './MenuButton.vue';

const router = useRouter();
const session = useSession();
const { t } = useSettings();
</script>

<template>
  <section class="safe-area fixed inset-0 z-30 flex flex-col justify-center gap-5 bg-night sm:pl-[12vw]">
    <h1 class="max-w-xl text-3xl text-balance text-signal">{{ t('over.title') }}</h1>
    <p class="max-w-prose text-lg text-bone/85">{{ t('over.body') }}</p>
    <nav class="flex flex-col items-start">
      <MenuButton autofocus @click="session.depart()">{{ t('over.retry') }}</MenuButton>
      <MenuButton @click="router.push('/')">{{ t('pause.quit') }}</MenuButton>
    </nav>
  </section>
</template>
