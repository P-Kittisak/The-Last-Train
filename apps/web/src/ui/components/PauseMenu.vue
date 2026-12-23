<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from 'vue';
import { useRouter } from 'vue-router';
import { SaveStore } from '../../save/SaveStore';
import type { SaveRecord, SlotId } from '../../save/types';
import { useFullscreen } from '../composables/useFullscreen';
import { useKeys } from '../composables/useKeys';
import { objectiveKey } from '../i18n/messages';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import MenuButton from './MenuButton.vue';
import SaveSlots from './SaveSlots.vue';
import SettingsPanel from './SettingsPanel.vue';

const router = useRouter();
const session = useSession();
const { t } = useSettings();
const fullscreen = useFullscreen();
const page = ref<'menu' | 'settings' | 'save' | 'load'>('menu');
const menu = useTemplateRef('menu');

onMounted(() => menu.value?.querySelector('button')?.focus({ preventScroll: true }));
useKeys((code) => {
  if (code !== 'Escape' && code !== 'KeyP') return;
  if (page.value !== 'menu') page.value = 'menu';
  else session.game?.play();
});

function pick(slot: SlotId, record: SaveRecord | null): void {
  if (page.value === 'save' && slot !== 'auto') session.saveTo(slot);
  else if (page.value === 'load' && record) {
    session.board(SaveStore.resume(record), false);
    session.depart();
  }
}

function quit(): void {
  session.keep();
  void router.push('/');
}
</script>

<template>
  <section class="safe-area fixed inset-0 z-20 overflow-y-auto bg-night/80">
    <div class="flex min-h-full items-center">
      <SettingsPanel v-if="page === 'settings'" @back="page = 'menu'" />
      <div v-else-if="page !== 'menu'" class="mx-auto flex w-full max-w-2xl flex-col gap-5">
        <h1 class="text-2xl">{{ t(page === 'save' ? 'pause.save' : 'pause.load') }}</h1>
        <SaveSlots :mode="page" @pick="pick" />
        <MenuButton @click="page = 'menu'">{{ t('common.back') }}</MenuButton>
      </div>
      <div v-else ref="menu" class="flex flex-col gap-4 sm:pl-[8vw] short:gap-1">
        <h1 class="text-3xl short:text-2xl">{{ t('pause.title') }}</h1>
        <p v-if="session.objective" class="max-w-md text-ash">{{ t(objectiveKey(session.objective)) }}</p>
        <nav class="flex flex-col items-start short:grid short:grid-cols-2 short:gap-x-10">
          <MenuButton @click="session.game?.play()">{{ t('pause.resume') }}</MenuButton>
          <MenuButton @click="page = 'save'">{{ t('pause.save') }}</MenuButton>
          <MenuButton @click="page = 'load'">{{ t('pause.load') }}</MenuButton>
          <MenuButton @click="page = 'settings'">{{ t('menu.settings') }}</MenuButton>
          <MenuButton v-if="fullscreen.supported" @click="fullscreen.toggle">
            {{ t(fullscreen.active.value ? 'menu.exitFullscreen' : 'menu.fullscreen') }}
          </MenuButton>
          <MenuButton @click="quit">{{ t('pause.quit') }}</MenuButton>
        </nav>
      </div>
    </div>
  </section>
</template>
