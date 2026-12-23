<script setup lang="ts">
import { reactive } from 'vue';
import { STATIONS, type StationId } from '../../../engine/story/content/puzzles';
import { stationKey } from '../../i18n/messages';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import MenuButton from '../MenuButton.vue';
import Stepper from '../Stepper.vue';
import PuzzleFrame from './PuzzleFrame.vue';

const session = useSession();
const { t } = useSettings();
const order = reactive({ station: 'shirakawa' as StationId, year: 64, month: 1, day: 1, oneWay: false });
const print = (): void =>
  void session.game?.story?.solve({ id: 'ticket', station: order.station, date: [order.year, order.month, order.day], oneWay: order.oneWay });
</script>

<template>
  <PuzzleFrame :title="t('puzzle.ticket.title')">
    <!-- The green tube of an eighties fare machine. -->
    <div class="crt flex flex-col gap-6 border-2 border-[#33423c] p-6 short:gap-3 short:p-4">
      <fieldset>
        <legend class="text-sm opacity-75">{{ t('puzzle.ticket.station') }}</legend>
        <div class="mt-2 grid grid-cols-3 gap-2">
          <label v-for="station in STATIONS" :key="station" class="key"><input v-model="order.station" type="radio" name="station" :value="station" class="sr-only" />{{ t(stationKey(station)) }}</label>
        </div>
      </fieldset>
      <div class="flex flex-wrap items-end justify-between gap-6 short:gap-3">
        <div class="flex gap-3" role="group" :aria-label="t('puzzle.ticket.date')">
          <Stepper v-model="order.year" :label="t('puzzle.ticket.year')" :min="40" :max="64" />
          <Stepper v-model="order.month" :label="t('puzzle.ticket.month')" :min="1" :max="12" />
          <Stepper v-model="order.day" :label="t('puzzle.ticket.day')" :min="1" :max="31" />
        </div>
        <fieldset class="flex gap-2">
          <legend class="sr-only">{{ t('puzzle.ticket.type') }}</legend>
          <label class="key px-4"><input v-model="order.oneWay" type="radio" name="type" :value="true" class="sr-only" />{{ t('puzzle.ticket.oneway') }}</label>
          <label class="key px-4"><input v-model="order.oneWay" type="radio" name="type" :value="false" class="sr-only" />{{ t('puzzle.ticket.return') }}</label>
        </fieldset>
      </div>
    </div>
    <template #actions><MenuButton @click="print">{{ t('puzzle.ticket.print') }}</MenuButton></template>
  </PuzzleFrame>
</template>

<style scoped>
@reference '../../style.css';
.crt {
  color: #a8ecca;
  background: repeating-linear-gradient(0deg, rgb(0 0 0 / 0.2) 0 1px, transparent 1px 3px), radial-gradient(ellipse at center, #0f3529, #06150f);
  text-shadow: 0 0 9px rgb(120 240 180 / 0.45);
}
.crt :deep(.text-ash) {
  color: inherit;
  opacity: 0.75;
}
.key {
  @apply grid min-h-11 cursor-pointer place-items-center border border-current/45 px-2 text-center has-checked:bg-[#a8ecca] has-checked:text-[#06150f] has-checked:[text-shadow:none] has-focus-visible:outline-2;
}
</style>
