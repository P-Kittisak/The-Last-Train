<script setup lang="ts">
import { Backpack, Flashlight, Hand, Pause } from '@lucide/vue';
import { computed, onBeforeUnmount, reactive, ref, useTemplateRef } from 'vue';
import { useSession } from '../stores/session';
import { useSettings } from '../stores/settings';
import TouchButton from './TouchButton.vue';

const session = useSession();
const { t } = useSettings();
const layer = useTemplateRef('layer');
const ring = useTemplateRef('ring');

const stick = reactive({ id: -1, originX: 0, originY: 0, x: 0, y: 0 });
const look = { id: -1, x: 0, y: 0 };
const sprint = ref(false);
/** The ring moves under the thumb and springs back to its corner afterwards. */
const shift = reactive({ x: 0, y: 0 });

const touch = computed(() => session.game!.touch);

function setSprint(on: boolean): void {
  sprint.value = on;
  touch.value.setSprint(on);
}

function toggleSprint(): void {
  if (session.player.crouching) touch.value.press('crouch');
  setSprint(!sprint.value);
}

function onDown(e: PointerEvent): void {
  const bounds = layer.value!.getBoundingClientRect();
  const x = (e.clientX - bounds.left) / bounds.width;
  const y = (e.clientY - bounds.top) / bounds.height;
  if (x < 0.45 && y > 0.3 && stick.id < 0) {
    const home = ring.value!.getBoundingClientRect();
    shift.x = e.clientX - (home.left + home.width / 2);
    shift.y = e.clientY - (home.top + home.height / 2);
    Object.assign(stick, { id: e.pointerId, originX: e.clientX, originY: e.clientY });
  } else if (look.id < 0) {
    Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
  } else return;
  layer.value!.setPointerCapture(e.pointerId);
}

function onMove(e: PointerEvent): void {
  if (e.pointerId === stick.id) {
    const radius = ring.value!.offsetWidth * 0.36;
    const dx = (e.clientX - stick.originX) / radius;
    const dy = (e.clientY - stick.originY) / radius;
    const length = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / length;
    stick.y = dy / length;
    touch.value.setMove(stick.x, -stick.y);
  } else if (e.pointerId === look.id) {
    touch.value.addLook(e.clientX - look.x, e.clientY - look.y);
    look.x = e.clientX;
    look.y = e.clientY;
  }
}

function onUp(e: PointerEvent): void {
  if (e.pointerId === stick.id) {
    Object.assign(stick, { id: -1, x: 0, y: 0 });
    shift.x = shift.y = 0;
    touch.value.setMove(0, 0);
    setSprint(false);
  } else if (e.pointerId === look.id) look.id = -1;
}

onBeforeUnmount(() => session.game?.touch.reset());
</script>

<template>
  <div
    ref="layer"
    class="controls fixed inset-0 z-10 touch-none"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div ref="ring" class="stick" :class="{ held: stick.id >= 0 }" :style="{ translate: `${shift.x}px ${shift.y}px` }">
      <svg viewBox="0 0 100 100" class="size-full" aria-hidden="true">
        <circle cx="50" cy="50" r="48.5" fill="rgb(5 6 7 / 0.3)" stroke="currentColor" stroke-width="1.6" />
        <path d="M50 7l4 5h-8zM50 93l4-5h-8zM7 50l5-4v8zM93 50l-5-4v8z" fill="currentColor" />
      </svg>
      <span class="knob" :style="{ translate: `${stick.x * 52}% ${stick.y * 52}%` }" />
    </div>

    <TouchButton :label="t('keys.pause')" class="pause" @press="session.game?.pause()"><Pause :size="20" :stroke-width="1.6" /></TouchButton>
    <TouchButton :label="t('keys.inventory')" class="bag" @press="touch.press('inventory')"><Backpack :size="20" :stroke-width="1.6" /></TouchButton>
    <TouchButton :label="t('keys.interact')" class="interact" :active="session.prompt !== null" @press="touch.press('interact')">
      <Hand class="size-[46%]" :stroke-width="1.4" />
    </TouchButton>
    <TouchButton :label="t('keys.flashlight')" class="torch" :active="session.player.flashlight" @press="touch.press('flashlight')">
      <Flashlight class="size-[46%]" :stroke-width="1.4" />
    </TouchButton>
    <TouchButton :label="t('keys.crouch')" class="crouch" :active="session.player.crouching" @press="touch.press('crouch')">
      <svg viewBox="0 0 24 24" class="size-[58%]" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="13.5" cy="5" r="2.2" /><path d="M12.5 8.6c-3 1.4-4.2 4-4 7.4l6.5-1.2-2 5.2h-5M12.8 10.5l3.7 2.6" />
      </svg>
    </TouchButton>
    <TouchButton :label="t('keys.sprint')" class="sprint" :active="sprint" @press="toggleSprint">
      <svg viewBox="0 0 24 24" class="size-[58%]" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="15.5" cy="4.2" r="2.1" /><path d="M7 9.2l3.6-2 3.6 1.4-2.6 5 3.6 2.6-1.2 5M11.6 13.6L9.8 17l-5 .4M14.2 8.6l2 2.8 3.2-.4" />
      </svg>
    </TouchButton>
  </div>
</template>

<style scoped>
.controls {
  /* One size drives the whole layout, so small phones and tablets keep the same proportions. */
  --u: clamp(3.1rem, 15vmin, 5rem);
  --right: max(1.1rem, env(safe-area-inset-right));
  --left: max(1.6rem, env(safe-area-inset-left));
  --bottom: max(1.1rem, env(safe-area-inset-bottom));
  color: rgb(221 214 198 / 0.85);
}
.stick {
  position: absolute;
  left: var(--left);
  bottom: calc(var(--bottom) + 0.4rem);
  width: calc(var(--u) * 1.95);
  height: calc(var(--u) * 1.95);
  opacity: 0.8;
  transition: translate 0.15s;
}
.stick.held {
  opacity: 1;
  transition: none;
}
.knob {
  position: absolute;
  inset: 22%;
  border: 1.5px solid currentColor;
  border-radius: 50%;
  background: rgb(221 214 198 / 0.14);
}
/* The thumb sweeps an arc around the interact button. */
.interact {
  width: calc(var(--u) * 1.22);
  height: calc(var(--u) * 1.22);
  right: calc(var(--right) + var(--u) * 1.3);
  bottom: calc(var(--bottom) + var(--u) * 1.05);
}
.torch,
.crouch,
.sprint {
  width: var(--u);
  height: var(--u);
}
.torch {
  right: calc(var(--right) + var(--u) * 0.35);
  bottom: calc(var(--bottom) + var(--u) * 2.3);
}
.crouch {
  right: var(--right);
  bottom: calc(var(--bottom) + var(--u) * 1.15);
}
.sprint {
  right: calc(var(--right) + var(--u) * 0.5);
  bottom: var(--bottom);
}
.pause,
.bag {
  width: 2.75rem;
  height: 2.75rem;
  right: var(--right);
  top: max(0.9rem, env(safe-area-inset-top));
}
.bag {
  right: calc(var(--right) + 3.4rem);
}
</style>
