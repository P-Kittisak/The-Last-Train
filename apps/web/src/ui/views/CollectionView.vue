<script setup lang="ts">
import { ref } from 'vue';
import { DOCUMENT_IDS, ENDING_IDS, type DocumentId } from '../../engine/story/ids';
import DocumentSheet from '../components/DocumentSheet.vue';
import SubPage from '../components/SubPage.vue';
import { documentKeys, endingKeys } from '../i18n/messages';
import { useSaves } from '../stores/saves';
import { useSettings } from '../stores/settings';

const saves = useSaves();
const { t } = useSettings();
const reading = ref<DocumentId | null>(saves.profile.documents[0] ?? null);
</script>

<template>
  <SubPage :title="t('collection.title')">
    <div class="grid items-start gap-x-10 gap-y-6 md:grid-cols-[17rem_1fr]">
      <div class="flex flex-col gap-5">
        <section>
          <h2 class="flex justify-between text-ash">{{ t('collection.documents') }}<span class="tabular-nums">{{ saves.profile.documents.length }} / {{ DOCUMENT_IDS.length }}</span></h2>
          <ul class="mt-1 max-h-72 overflow-y-auto border-y border-bone/12 max-md:max-h-52">
            <li v-for="id in DOCUMENT_IDS" :key="id">
              <button
                type="button" class="min-h-10 w-full truncate text-left hover:text-signal disabled:cursor-default disabled:text-bone/30" :class="reading === id && 'text-signal'"
                :disabled="!saves.profile.documents.includes(id)" @click="reading = id"
              >{{ saves.profile.documents.includes(id) ? t(documentKeys(id).title) : t('common.locked') }}</button>
            </li>
          </ul>
        </section>
        <section>
          <h2 class="flex justify-between text-ash">{{ t('collection.endings') }}<span class="tabular-nums">{{ saves.profile.endings.length }} / {{ ENDING_IDS.length }}</span></h2>
          <ul class="mt-1 border-y border-bone/12 py-1">
            <li v-for="id in ENDING_IDS" :key="id" class="py-1" :class="!saves.profile.endings.includes(id) && 'text-bone/30'">
              {{ saves.profile.endings.includes(id) ? t(endingKeys(id).title) : t('common.locked') }}
            </li>
          </ul>
        </section>
      </div>
      <DocumentSheet v-if="reading" :id="reading" />
      <p v-else class="text-ash">{{ t('collection.pick') }}</p>
    </div>
  </SubPage>
</template>
