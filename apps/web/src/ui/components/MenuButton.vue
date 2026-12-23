<script setup lang="ts">
import { useSession } from '../stores/session';

const session = useSession();
</script>

<template>
  <button
    type="button"
    class="group text-lift flex min-h-11 items-center gap-3 text-left text-lg text-bone/80 transition-colors hover:text-bone focus-visible:text-bone disabled:pointer-events-none disabled:text-bone/35 short:min-h-10 short:text-base"
    @pointerenter="(e) => e.pointerType === 'mouse' && session.game?.audio.blip('ui_move')"
    @click="session.game?.audio.blip('ui_confirm')"
  >
    <span class="h-px w-4 shrink-0 bg-signal transition-[width] duration-300 group-hover:w-9 group-focus-visible:w-9 group-disabled:bg-bone/25" />
    <slot />
  </button>
</template>
