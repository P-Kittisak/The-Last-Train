<script setup lang="ts">
import { useSession } from '../../stores/session';
import BellsPuzzle from './BellsPuzzle.vue';
import ClockPuzzle from './ClockPuzzle.vue';
import DialogueModal from './DialogueModal.vue';
import DocumentModal from './DocumentModal.vue';
import InventoryModal from './InventoryModal.vue';
import TicketPuzzle from './TicketPuzzle.vue';

const session = useSession();
const PUZZLES = { ticket: TicketPuzzle, clock: ClockPuzzle, bells: BellsPuzzle } as const;
</script>

<template>
  <div v-if="session.modal" class="relative z-20">
    <DialogueModal v-if="session.modal.kind === 'dialogue'" :modal="session.modal" />
    <DocumentModal v-else-if="session.modal.kind === 'document'" :id="session.modal.id" :is-new="session.modal.isNew" />
    <InventoryModal v-else-if="session.modal.kind === 'inventory'" />
    <component :is="PUZZLES[session.modal.id]" v-else />
  </div>
</template>
