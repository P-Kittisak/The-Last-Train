<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import AchievementToast from './components/AchievementToast.vue';
import ErrorScreen from './components/ErrorScreen.vue';
import { useSession } from './stores/session';
import { useSettings } from './stores/settings';

const session = useSession();
const settings = useSettings();
const canvas = useTemplateRef('canvas');

onMounted(() => session.start(canvas.value!));
onBeforeUnmount(() => session.stop());
watch(settings.values, (values) => session.game?.applySettings({ ...values }));
</script>

<template>
  <canvas ref="canvas" class="fixed inset-0 block size-full touch-none" />
  <ErrorScreen v-if="session.error" :reason="session.error" />
  <RouterView v-else-if="session.game" />
  <AchievementToast />
  <p
    v-if="settings.values.showFps && session.game"
    class="text-lift pointer-events-none fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 text-xs tabular-nums text-ash"
  >
    {{ session.fps }} FPS
  </p>
</template>
