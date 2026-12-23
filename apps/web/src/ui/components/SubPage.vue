<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import MenuButton from './MenuButton.vue';

/** A page behind the title screen: heading, content, and the way back. */
defineProps<{ title: string }>();
const router = useRouter();
const session = useSession();
const { t } = useSettings();
onMounted(() => void session.game?.showTitle());
</script>

<template>
  <main class="safe-area fixed inset-0 overflow-y-auto bg-night/80" @keydown.esc="router.push('/')">
    <section class="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-6 py-4">
      <h1 class="text-2xl">{{ title }}</h1>
      <slot />
      <MenuButton @click="router.push('/')">{{ t('common.back') }}</MenuButton>
    </section>
  </main>
</template>
