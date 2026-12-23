<script setup lang="ts">
import { achievementKeys } from '../i18n/messages';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

const session = useSession();
const { t } = useSettings();
</script>

<template>
  <Transition name="fade">
    <div
      v-if="session.toast" :key="session.toast" role="status"
      class="text-lift pointer-events-none fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(4.75rem,calc(env(safe-area-inset-right)+4rem))] z-40 max-w-[44vw] border-r-2 border-signal pr-3 text-right"
    >
      <p class="text-sm text-ash">{{ t('achievements.got') }}</p>
      <p class="text-lg">{{ t(achievementKeys(session.toast).name) }}</p>
    </div>
  </Transition>
</template>
