<script setup lang="ts">
import { useRouter } from 'vue-router';
import { SaveStore } from '../../save/SaveStore';
import type { SaveRecord, SlotId } from '../../save/types';
import SaveSlots from '../components/SaveSlots.vue';
import SubPage from '../components/SubPage.vue';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';

const router = useRouter();
const session = useSession();
const { t } = useSettings();

function load(_: SlotId, record: SaveRecord | null): void {
  if (!record) return;
  session.board(SaveStore.resume(record), false);
  void router.push('/play');
}
</script>

<template>
  <SubPage :title="t('saves.title')"><SaveSlots mode="load" @pick="load" /></SubPage>
</template>
