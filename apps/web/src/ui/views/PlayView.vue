<script setup lang="ts">
import { onMounted } from 'vue';
import Captions from '../components/Captions.vue';
import EndingScreen from '../components/EndingScreen.vue';
import GameHud from '../components/GameHud.vue';
import GameOverScreen from '../components/GameOverScreen.vue';
import LoadingScreen from '../components/LoadingScreen.vue';
import ModalHost from '../components/modals/ModalHost.vue';
import PauseMenu from '../components/PauseMenu.vue';
import ReadyScreen from '../components/ReadyScreen.vue';
import TouchControls from '../components/TouchControls.vue';
import { useSession } from '../stores/session';

const session = useSession();
onMounted(() => session.depart());
</script>

<template>
  <main>
    <template v-if="session.phase === 'playing'">
      <GameHud />
      <TouchControls v-if="session.inputMode === 'touch'" />
    </template>
    <ModalHost v-if="session.phase === 'modal'" />
    <Captions v-if="session.phase === 'playing' || session.phase === 'modal' || session.phase === 'paused'" />
    <Transition name="fade">
      <LoadingScreen v-if="session.phase === 'loading' || session.phase === 'title'" />
      <ReadyScreen v-else-if="session.phase === 'ready'" />
      <PauseMenu v-else-if="session.phase === 'paused'" />
      <EndingScreen v-else-if="session.phase === 'over' && session.journey" :journey="session.journey" />
      <GameOverScreen v-else-if="session.phase === 'over'" />
    </Transition>
  </main>
</template>
