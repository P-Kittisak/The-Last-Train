<script setup lang="ts">
import { LOCALE_NAMES, LOCALES } from '../i18n/messages';
import { useSettings } from '../stores/settings';
import { QUALITY_OPTIONS, RANGES } from '../stores/settingsSchema';
import MenuButton from './MenuButton.vue';

defineEmits<{ back: [] }>();
const { values, t } = useSettings();

const percent = (v: number): string => `${Math.round(v * 100)}%`;
const sliders = [
  { key: 'brightness', format: percent },
  { key: 'sensitivity', format: (v: number) => `${v.toFixed(1)}×` },
  { key: 'fov', format: (v: number) => `${v}°` },
  { key: 'volume', format: percent },
  { key: 'effects', format: percent },
  { key: 'ambience', format: percent },
] as const;
const toggles = ['invertY', 'reduceMotion', 'soundCues', 'showFps'] as const;
</script>

<template>
  <section class="mx-auto flex w-full max-w-xl flex-col gap-5">
    <h1 class="text-2xl">{{ t('settings.title') }}</h1>

    <div class="flex flex-col divide-y divide-bone/12 border-y border-bone/12">
      <fieldset class="row">
        <legend class="contents"><span class="label">{{ t('settings.language') }}</span></legend>
        <div class="flex flex-wrap gap-x-1">
          <label v-for="locale in LOCALES" :key="locale" :lang="locale" class="choice">
            <input v-model="values.locale" type="radio" name="locale" :value="locale" class="sr-only" />
            {{ LOCALE_NAMES[locale] }}
          </label>
        </div>
      </fieldset>

      <fieldset class="row">
        <legend class="contents"><span class="label">{{ t('settings.quality') }}</span></legend>
        <div class="flex flex-wrap gap-x-1">
          <label v-for="option in QUALITY_OPTIONS" :key="option" class="choice">
            <input v-model="values.quality" type="radio" name="quality" :value="option" class="sr-only" />
            {{ t(`settings.quality.${option}`) }}
          </label>
        </div>
      </fieldset>

      <label v-for="{ key, format } in sliders" :key="key" class="row">
        <span class="label">{{ t(`settings.${key}`) }}</span>
        <span class="flex min-w-0 flex-1 items-center justify-end gap-3">
          <input v-model.number="values[key]" type="range" v-bind="RANGES[key]" class="slider h-11 w-full max-w-56 min-w-0" />
          <output class="w-12 shrink-0 text-right text-sm tabular-nums text-ash">{{ format(values[key]) }}</output>
        </span>
      </label>

      <label v-for="key in toggles" :key="key" class="row cursor-pointer">
        <span>
          <span class="label">{{ t(`settings.${key}`) }}</span>
          <span v-if="key === 'reduceMotion' || key === 'soundCues'" class="block text-sm text-ash">{{ t(`settings.${key}.hint`) }}</span>
        </span>
        <input v-model="values[key]" type="checkbox" class="size-5 shrink-0 accent-signal" />
      </label>
    </div>

    <MenuButton @click="$emit('back')">{{ t('common.back') }}</MenuButton>
  </section>
</template>

<style scoped>
@reference '../style.css';
.row {
  @apply flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1.5;
}
fieldset.row {
  @apply max-sm:flex-col max-sm:items-start;
}
.label {
  @apply text-bone;
}
.choice {
  @apply flex min-h-11 cursor-pointer items-center border-b-2 border-transparent px-3 text-ash hover:text-bone has-checked:border-signal has-checked:text-bone has-focus-visible:outline-2 has-focus-visible:outline-signal;
}
</style>
