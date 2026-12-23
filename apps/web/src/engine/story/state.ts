import {
  CHAPTER_IDS, DOCUMENT_IDS, LOST_ITEMS,
  type CarId, type ChapterId, type ChoiceId, type DocumentId, type FlagId, type ItemId, type ObjectiveId,
} from './ids';

export const INVENTORY_SLOTS = 6;

export interface PlayerPlace {
  car: CarId;
  /** Relative to the middle of the carriage, so saves survive changes to the train's length. */
  x: number;
  z: number;
  yaw: number;
}

export interface GameState {
  chapter: ChapterId;
  flags: Partial<Record<FlagId, true>>;
  inventory: (ItemId | null)[];
  /** Charges left in the protective charm. */
  omamori: number;
  documents: DocumentId[];
  choices: Partial<Record<ChoiceId, string>>;
  /** 0 (broken) to 100 (calm). */
  sanity: number;
  timesCaught: number;
  place: PlayerPlace;
  playSeconds: number;
  /** Drives random events, so a reloaded game does not repeat the same scares. */
  seed: number;
}

export function createState(seed = 1): GameState {
  return {
    chapter: 'prologue', flags: {}, inventory: Array.from({ length: INVENTORY_SLOTS }, () => null), omamori: 0, documents: [], choices: {},
    sanity: 100, timesCaught: 0, place: { car: 'passengerA', x: 0, z: 1.2, yaw: 0 }, playSeconds: 0, seed,
  };
}

/** Everything a player must have done to stand at the start of a chapter. */
const STEPS: Record<ChapterId, (s: GameState) => void> = {
  prologue: () => {},
  ch1: (s) => {
    s.flags.phoneRead = s.flags.oldWomanMet = s.flags.ticketBought = true;
    s.inventory[0] = 'ticket';
    s.inventory[1] = 'omamori';
    s.omamori = 3;
    s.choices.oldwoman = 'kind';
    addDocuments(s, 'note', 'fare', 'oldticket');
    s.place = { car: 'passengerB', x: 0, z: -8, yaw: Math.PI };
  },
  ch2: (s) => {
    s.flags.conductorMet = s.flags.childMet = s.flags.fuseTaken = s.flags.power = true;
    s.place = { car: 'dining', x: 0, z: -8, yaw: Math.PI };
  },
  ch3: (s) => {
    s.flags.waiterMet = s.flags.clockSet = s.flags.storageKeyTaken = true;
    addDocuments(s, 'kitchen');
    s.place = { car: 'storage', x: 0, z: -8, yaw: Math.PI };
  },
  ch4: (s) => {
    s.flags.ledgerRead = s.flags.lostReturned = s.flags.combFound = true;
    for (const item of LOST_ITEMS) s.flags[`found.${item}`] = true;
    s.inventory[2] = 'comb';
    s.inventory[3] = 'music_cylinder';
    s.place = { car: 'medical', x: 0, z: -8, yaw: Math.PI };
  },
  ch5: (s) => {
    s.flags.cylinderPlaced = s.flags.bellsRung = true;
    s.inventory[3] = null;
    s.place = { car: 'lastCar', x: 0, z: -8, yaw: Math.PI };
  },
  finale: (s) => {
    s.flags.yuiFound = s.flags.crewKeyTaken = s.flags.loopBroken = true;
    s.inventory[3] = 'crew_key';
    s.place = { car: 'firstClass', x: 0, z: 8, yaw: 0 };
  },
};

/** A fresh state for "chapter select". `documents` are the ones the player has already collected. */
export function stateAtChapter(chapter: ChapterId, documents: readonly DocumentId[] = [], seed = 1): GameState {
  const state = createState(seed);
  for (const id of CHAPTER_IDS) {
    STEPS[id](state);
    state.chapter = id;
    if (id === chapter) break;
  }
  if (chapter !== 'prologue') addDocuments(state, ...documents);
  return state;
}

export function addDocuments(state: GameState, ...ids: DocumentId[]): void {
  state.documents = DOCUMENT_IDS.filter((id) => state.documents.includes(id) || ids.includes(id));
}

export const lostFound = (s: GameState): number => LOST_ITEMS.filter((item) => s.flags[`found.${item}`]).length;

/** What to do next follows from what has been done; nothing extra to save or to get out of step. */
export function objectiveOf(s: GameState): ObjectiveId {
  const f = s.flags;
  switch (s.chapter) {
    case 'prologue':
      return !f.phoneRead ? 'readPhone' : !f.oldWomanMet ? 'askOldWoman' : !f.ticketBought ? 'buyTicket' : 'passGate';
    case 'ch1':
      return f.power ? 'toDining' : f.fuseTaken ? 'fitFuse' : 'findFuse';
    case 'ch2':
      return !f.waiterMet ? 'askWaiter' : !f.clockSet ? 'setClock' : !f.storageKeyTaken ? 'openDrawer' : 'toStorage';
    case 'ch3':
      return !f.ledgerRead ? 'readLedger' : f.lostReturned ? 'toMedical' : lostFound(s) < LOST_ITEMS.length ? 'findLost' : 'returnLost';
    case 'ch4':
      return !f.cylinderPlaced ? 'musicBox' : !f.bellsRung ? 'ringBells' : 'toLastCar';
    case 'ch5':
      if (!f.yuiFound) return 'findYui';
      if (!f.crewKeyTaken) return 'takeCrewKey';
      return s.place.car === 'passengerB' && !f.loopBroken ? 'breakLoop' : 'runForward';
    case 'finale':
      return s.place.car === 'cab' ? 'faceConductor' : 'enterCab';
  }
}
