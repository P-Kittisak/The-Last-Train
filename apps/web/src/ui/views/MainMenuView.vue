<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import MenuButton from '../components/MenuButton.vue';
import TrailerScreen from '../components/TrailerScreen.vue';
import { SaveStore } from '../../save/SaveStore';
import { useFullscreen } from '../composables/useFullscreen';
import { useSaves } from '../stores/saves';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import { trailerSeen } from '../trailer';

const router = useRouter();
const session = useSession();
const saves = useSaves();
const { t } = useSettings();
const fullscreen = useFullscreen();
const latest = computed(() => saves.newest());
const asking = ref(false);
/** Offered once to everybody, and played at once to those who ask for it. */
const trailer = ref<'offer' | 'play' | null>(trailerSeen() ? null : 'offer');

onMounted(() => void session.game?.showTitle());

function resume(): void {
  session.board(SaveStore.resume(latest.value!), false);
  void router.push('/play');
}
function begin(sure: boolean): void {
  if (!sure && saves.get('auto')) {
    asking.value = true;
    return;
  }
  session.board(session.newGame(), true);
  void router.push('/play');
}
</script>

<template>
  <TrailerScreen v-if="trailer" :offer="trailer === 'offer'" @close="trailer = null" />
  <main v-else class="safe-area fixed inset-0 overflow-y-auto bg-linear-to-t from-night/90 via-night/25 to-transparent sm:bg-linear-to-r sm:from-night/85 sm:via-night/30 short:bg-linear-to-t short:from-night/95 short:via-night/65">
    <div class="flex min-h-full flex-col justify-end gap-5 sm:pb-[4vh] sm:pl-[4vw] short:flex-row short:items-end short:justify-start short:gap-14 short:pb-0">
      <h1 class="text-lift flex items-end gap-5" aria-label="The Last Train">
        <span lang="ja" class="text-5xl leading-none font-bold text-signal [writing-mode:vertical-rl] sm:text-6xl short:text-4xl" aria-hidden="true">終電</span>
        <span lang="en" class="text-4xl leading-[1.05] font-bold sm:text-6xl short:text-4xl">The Last<br />Train</span>
      </h1>
      <div v-if="asking" class="max-w-sm" role="alertdialog" :aria-label="t('newgame.title')">
        <h2 class="text-lift text-xl">{{ t('newgame.title') }}</h2>
        <p class="text-lift mt-2 text-bone/80">{{ t('newgame.body') }}</p>
        <nav class="mt-2 flex flex-col items-start">
          <MenuButton @click="begin(true)">{{ t('newgame.confirm') }}</MenuButton>
          <MenuButton @click="asking = false">{{ t('common.cancel') }}</MenuButton>
        </nav>
      </div>
      <nav v-else class="flex flex-col items-start short:grid short:grid-cols-2 short:gap-x-10">
        <MenuButton v-if="latest" @click="resume">{{ t('menu.continue') }}</MenuButton>
        <MenuButton @click="begin(false)">{{ t('menu.start') }}</MenuButton>
        <MenuButton @click="router.push('/chapters')">{{ t('menu.chapters') }}</MenuButton>
        <MenuButton v-if="latest" @click="router.push('/saves')">{{ t('menu.saves') }}</MenuButton>
        <MenuButton @click="router.push('/collection')">{{ t('menu.collection') }}</MenuButton>
        <MenuButton @click="router.push('/achievements')">{{ t('menu.achievements') }}</MenuButton>
        <MenuButton @click="trailer = 'play'">{{ t('menu.trailer') }}</MenuButton>
        <MenuButton v-if="saves.accounts" @click="router.push('/account')">{{ t('menu.account') }}</MenuButton>
        <MenuButton @click="router.push('/settings')">{{ t('menu.settings') }}</MenuButton>
        <MenuButton v-if="fullscreen.supported" @click="fullscreen.toggle">
          {{ t(fullscreen.active.value ? 'menu.exitFullscreen' : 'menu.fullscreen') }}
        </MenuButton>
      </nav>
    </div>
  </main>
</template>
