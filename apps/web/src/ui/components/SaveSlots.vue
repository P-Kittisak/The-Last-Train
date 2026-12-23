<script setup lang="ts">
import { computed, ref } from 'vue';
import { MANUAL_SLOTS, type SaveRecord, type SlotId } from '../../save/types';
import { dateTime, duration } from '../composables/format';
import { chapterKeys } from '../i18n/messages';
import { useSaves } from '../stores/saves';
import { useSettings } from '../stores/settings';

const props = defineProps<{ mode: 'save' | 'load' }>();
const emit = defineEmits<{ pick: [slot: SlotId, record: SaveRecord | null] }>();
const saves = useSaves();
const { t, values } = useSettings();
const rows = computed(() => (props.mode === 'save' ? [...MANUAL_SLOTS] : (['auto', ...MANUAL_SLOTS] as const)).map((id) => ({ id, record: saves.get(id) })));
/** Replacing or deleting takes a second press on the same button. */
const armed = ref('');

function press(slot: SlotId, record: SaveRecord | null): void {
  if (props.mode === 'save' && record && armed.value !== `save${slot}`) armed.value = `save${slot}`;
  else {
    armed.value = '';
    emit('pick', slot, record);
  }
}

function remove(slot: SlotId): void {
  if (armed.value !== `delete${slot}`) armed.value = `delete${slot}`;
  else {
    armed.value = '';
    saves.remove(slot);
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p v-if="!saves.durable" role="alert" class="text-signal">{{ t('saves.volatile') }}</p>
    <ul class="divide-y divide-bone/12 border-y border-bone/12">
      <li v-for="{ id, record } in rows" :key="id" class="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-1 py-2">
        <div class="min-w-0 flex-1 basis-52">
          <p class="text-bone">
            {{ id === 'auto' ? t('saves.auto') : `${t('saves.slot')} ${id}` }}
            <template v-if="record"><span class="text-ash"> · </span>{{ t(chapterKeys(record.state.chapter).name) }}</template>
          </p>
          <p class="text-sm tabular-nums text-ash">
            <template v-if="record">{{ dateTime(record.savedAt, values.locale) }} · {{ duration(record.state.playSeconds) }} · {{ t('saves.calm') }} {{ Math.round(record.state.sanity) }}%</template>
            <template v-else>{{ t('saves.empty') }}</template>
          </p>
        </div>
        <div class="flex gap-1">
          <button v-if="mode === 'save' || record" type="button" class="min-h-11 px-3 hover:text-signal" :class="armed === `save${id}` && 'text-signal'" @click="press(id, record)">
            {{ mode === 'load' ? t('saves.load') : armed === `save${id}` ? t('saves.overwrite') : t('saves.save') }}
          </button>
          <button
            v-if="record && id !== 'auto'" type="button" class="min-h-11 px-3 hover:text-signal"
            :class="armed === `delete${id}` ? 'text-signal underline underline-offset-4' : 'text-ash'" @click="remove(id)"
          >{{ t('saves.delete') }}</button>
        </div>
      </li>
    </ul>
  </div>
</template>
