<script setup lang="ts">
import { computed, ref } from 'vue';
import { asset } from '../../../engine/core/assets';
import { ITEMS } from '../../../engine/story/content/items';
import { useKeys } from '../../composables/useKeys';
import { categoryKey, documentKeys, itemKeys } from '../../i18n/messages';
import { useSession } from '../../stores/session';
import { useSettings } from '../../stores/settings';
import DocumentSheet from '../DocumentSheet.vue';
import MenuButton from '../MenuButton.vue';

const session = useSession();
const { t } = useSettings();
const slot = ref(Math.max(0, session.bag.items.findIndex((i) => i !== null)));
const item = computed(() => session.bag.items[slot.value] ?? null);
/** Papers are kept apart from the six slots. */
const papers = computed(() => (void session.bag, session.game?.story?.state.documents ?? []));
const reading = ref<(typeof papers.value)[number] | null>(null);
const close = (): void => session.game?.story?.closeModal();
const use = (): void => void (item.value && session.game?.story?.useItem(item.value));

useKeys((code, event) => {
  const digit = /^Digit([1-6])$/.exec(code);
  if (digit) {
    slot.value = Number(digit[1]) - 1;
    reading.value = null;
  } else if (code === 'Escape' && reading.value) reading.value = null;
  else if (code === 'Escape' || code === 'KeyI' || code === 'Tab') close();
  else return;
  event.preventDefault();
});
</script>

<template>
  <section class="safe-area fixed inset-0 overflow-y-auto bg-night/85" role="dialog" aria-modal="true" :aria-label="t('inventory.title')">
    <div class="mx-auto grid min-h-full max-w-4xl content-center items-start gap-x-10 gap-y-6 md:grid-cols-[22rem_1fr] short:grid-cols-[18rem_1fr]">
      <div class="flex flex-col gap-4">
        <h1 class="text-2xl">{{ t('inventory.title') }}</h1>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="(held, i) in session.bag.items" :key="i" type="button" class="relative grid aspect-square place-items-center border transition-colors"
            :class="i === slot && !reading ? 'border-signal bg-bone/10' : 'border-bone/20 bg-night/60 hover:border-bone/50'"
            :aria-label="held ? t(itemKeys(held).name) : t('inventory.empty')" :aria-pressed="i === slot && !reading" @click="(slot = i), (reading = null)"
          >
            <img v-if="held" :src="asset(`items/${held}.webp`)" alt="" draggable="false" class="size-full object-contain p-1" />
            <span v-if="held === 'omamori'" class="absolute right-1.5 bottom-0.5 text-sm tabular-nums text-ash">{{ session.bag.charges }}</span>
          </button>
        </div>
        <div v-if="papers.length">
          <p class="text-sm text-ash">{{ t('collection.documents') }}</p>
          <ul class="max-h-48 overflow-y-auto">
            <li v-for="id in papers" :key="id">
              <button type="button" class="min-h-10 w-full truncate text-left hover:text-signal" :class="reading === id ? 'text-signal' : 'text-bone/80'" @click="reading = id">
                {{ t(documentKeys(id).title) }}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <div class="flex min-h-64 flex-col items-start gap-3 md:pt-12 short:min-h-0 short:pt-10">
        <DocumentSheet v-if="reading" :id="reading" class="w-full" />
        <template v-else-if="item">
          <img :src="asset(`items/${item}.webp`)" alt="" draggable="false" class="size-44 object-contain short:size-28" />
          <p class="text-sm text-signal">{{ t(categoryKey(ITEMS[item].category)) }}</p>
          <h2 class="text-xl">{{ t(itemKeys(item).name) }}</h2>
          <p class="max-w-prose text-ash">{{ t(itemKeys(item).text) }}</p>
          <p v-if="item === 'omamori'" class="text-sm text-ash">{{ t('inventory.left') }} {{ session.bag.charges }}</p>
          <MenuButton @click="use">{{ t('inventory.use') }}</MenuButton>
        </template>
        <p v-else class="text-ash">{{ t('inventory.pick') }}</p>
        <MenuButton @click="close">{{ t('common.close') }}</MenuButton>
      </div>
    </div>
  </section>
</template>
