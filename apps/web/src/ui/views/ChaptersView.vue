<script setup lang="ts">
import { useRouter } from 'vue-router';
import { CHAPTER_IDS, type ChapterId } from '../../engine/story/ids';
import { stateAtChapter } from '../../engine/story/state';
import SubPage from '../components/SubPage.vue';
import { chapterKeys } from '../i18n/messages';
import { useSaves } from '../stores/saves';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

const router = useRouter();
const session = useSession();
const saves = useSaves();
const { t } = useSettings();

function begin(chapter: ChapterId): void {
  session.board(stateAtChapter(chapter, saves.profile.documents, 1 + Math.floor(Math.random() * 1e6)), true);
  void router.push('/play');
}
</script>

<template>
  <SubPage :title="t('chapters.title')">
    <p class="max-w-prose text-ash">{{ t('chapters.hint') }}</p>
    <ol class="divide-y divide-bone/12 border-y border-bone/12">
      <li v-for="id in CHAPTER_IDS" :key="id">
        <button
          type="button" class="flex min-h-14 w-full items-baseline gap-4 py-3 text-left hover:text-signal disabled:cursor-default disabled:text-bone/30"
          :disabled="!saves.profile.chapters.includes(id)" @click="begin(id)"
        >
          <span class="w-24 shrink-0 text-sm" :class="saves.profile.chapters.includes(id) && 'text-ash'">{{ t(chapterKeys(id).number) }}</span>
          <span class="text-lg">{{ saves.profile.chapters.includes(id) ? t(chapterKeys(id).name) : '— — —' }}</span>
        </button>
      </li>
    </ol>
  </SubPage>
</template>
