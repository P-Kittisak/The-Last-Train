<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import SettingsPanel from '../components/SettingsPanel.vue';
import { useSession } from '../stores/session';

const router = useRouter();
const session = useSession();
onMounted(() => void session.game?.showTitle());
</script>

<template>
  <main class="safe-area fixed inset-0 overflow-y-auto bg-night/75">
    <div class="flex min-h-full items-center"><SettingsPanel @back="router.push('/')" /></div>
  </main>
</template>
