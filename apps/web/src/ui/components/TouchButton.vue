<script setup lang="ts">
defineProps<{ label: string; active?: boolean }>();
const emit = defineEmits<{ press: [] }>();

// Act on touch-down: waiting for a click feels late, and a moving thumb may never produce one.
function onDown(e: PointerEvent): void {
  if (e.button !== 0) return;
  e.stopPropagation();
  emit('press');
}
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :aria-pressed="active"
    class="absolute grid touch-none place-items-center rounded-full border-[1.5px] transition-colors"
    :class="active ? 'border-signal bg-signal/35 text-bone' : 'border-bone/75 bg-night/35 text-bone/90 active:bg-bone/25'"
    @pointerdown="onDown"
    @keydown.enter.prevent="emit('press')"
    @keydown.space.prevent="emit('press')"
  >
    <slot />
  </button>
</template>
