<script setup lang="ts">
import { ACHIEVEMENT_IDS } from '../../engine/story/ids';
import SubPage from '../components/SubPage.vue';
import { achievementKeys } from '../i18n/messages';
import { useSaves } from '../stores/saves';
import { useSettings } from '../stores/settings';

const saves = useSaves();
const { t } = useSettings();
</script>

<template>
  <SubPage :title="t('achievements.title')">
    <ul class="grid gap-x-10 border-t border-bone/12 sm:grid-cols-2">
      <li v-for="id in ACHIEVEMENT_IDS" :key="id" class="flex items-center gap-4 border-b border-bone/12 py-3" :class="!saves.profile.achievements.includes(id) && 'opacity-45'">
        <span class="size-2.5 shrink-0 rotate-45 border border-signal" :class="saves.profile.achievements.includes(id) && 'bg-signal'" />
        <span>
          <!-- The endings keep their secrets until they are reached. -->
          <span class="block">{{ id.startsWith('end_') && !saves.profile.achievements.includes(id) ? t('common.locked') : t(achievementKeys(id).name) }}</span>
          <span class="block text-sm text-ash">{{ t(achievementKeys(id).text) }}</span>
        </span>
      </li>
    </ul>
  </SubPage>
</template>
