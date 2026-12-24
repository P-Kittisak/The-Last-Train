/** Every name the story uses. Text for them lives in the UI, one file per language. */
export const CAR_IDS = ['lastCar', 'medical', 'storage', 'dining', 'passengerB', 'passengerA', 'firstClass', 'cab'] as const;
export type CarId = (typeof CAR_IDS)[number];

export const CHAPTER_IDS = ['prologue', 'ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'finale'] as const;
export type ChapterId = (typeof CHAPTER_IDS)[number];

export const ITEM_IDS = ['ticket', 'omamori', 'fuse', 'storage_key', 'comb', 'music_cylinder', 'crew_key'] as const;
export type ItemId = (typeof ITEM_IDS)[number];
export type ItemCategory = 'key' | 'tool' | 'charm' | 'keepsake';

export const DOCUMENT_IDS = [
  'note', 'routemap', 'fare', 'oldticket', 'newspaper', 'kitchen', 'tag', 'letter', 'nurse', 'lullaby', 'yuidiary', 'manifest', 'portrait', 'orders',
] as const;
export type DocumentId = (typeof DOCUMENT_IDS)[number];

export const LOST_ITEMS = ['watch', 'camera', 'duck', 'alarm', 'gloves'] as const;
export type LostItem = (typeof LOST_ITEMS)[number];

export const PROP_IDS = [
  'a.phone', 'a.oldwoman', 'a.map', 'a.fare', 'a.oldticket', 'a.machine',
  'b.child', 'b.newspaper', 'b.fuse', 'b.breaker',
  'd.waiter', 'd.slip', 'd.clock', 'd.drawer',
  's.ledger', 's.watch', 's.camera', 's.duck', 's.alarm', 's.gloves', 's.comb', 's.tag', 's.letter',
  'm.log', 'm.musicbox', 'm.lullaby', 'm.bell1', 'm.bell2', 'm.bell3', 'm.bell4', 'm.intercom', 'm.woman',
  'l.yui', 'l.diary', 'l.manifest', 'l.hook',
  'f.portrait', 'f.orders', 'c.conductor',
] as const;
export type PropId = (typeof PROP_IDS)[number];

export const HIDE_IDS = ['a.hide', 'b.hide', 'd.hide1', 'd.hide2', 's.hide1', 's.hide2', 'm.hide1', 'm.hide2', 'l.hide', 'f.hide'] as const;
export type HideId = (typeof HIDE_IDS)[number];

export const FLAG_IDS = [
  'phoneRead', 'oldWomanMet', 'ticketBought',
  'conductorMet', 'childMet', 'fuseTaken', 'power',
  'waiterMet', 'clockSet', 'storageKeyTaken',
  'ledgerRead', 'lostReturned', 'combFound', 'found.watch', 'found.camera', 'found.duck', 'found.alarm', 'found.gloves',
  'cylinderPlaced', 'bellsRung', 'combReturned', 'nurseMet',
  'yuiFound', 'crewKeyTaken', 'loopBroken',
  'caught', 'usedOmamori',
] as const;
export type FlagId = (typeof FLAG_IDS)[number];

export const CHOICE_IDS = ['oldwoman', 'conductor', 'meal', 'nurse', 'yui', 'final'] as const;
export type ChoiceId = (typeof CHOICE_IDS)[number];

export const ENDING_IDS = ['normal', 'bad', 'true', 'secret'] as const;
export type EndingId = (typeof ENDING_IDS)[number];

export const ACHIEVEMENT_IDS = [
  'first_ticket', 'midnight', 'lost_property', 'lullaby', 'comb', 'reunion', 'archivist', 'untouched',
  'end_normal', 'end_bad', 'end_true', 'end_secret',
] as const;
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

export const PUZZLE_IDS = ['ticket', 'clock', 'bells'] as const;
export type PuzzleId = (typeof PUZZLE_IDS)[number];

export const OBJECTIVE_IDS = [
  'readPhone', 'askOldWoman', 'buyTicket', 'passGate', 'findFuse', 'fitFuse', 'toDining', 'askWaiter', 'setClock', 'openDrawer', 'toStorage',
  'readLedger', 'findLost', 'returnLost', 'toMedical', 'musicBox', 'ringBells', 'toLastCar', 'findYui', 'takeCrewKey', 'runForward', 'breakLoop',
  'enterCab', 'faceConductor',
] as const;
export type ObjectiveId = (typeof OBJECTIVE_IDS)[number];

export const PROMPT_IDS = [
  'door.open', 'door.close', 'door.locked', 'look', 'read', 'talk', 'take', 'use', 'listen', 'ring', 'open', 'give', 'hide', 'leaveHiding',
] as const;
export type PromptId = (typeof PROMPT_IDS)[number];

export const NOTICE_IDS = [
  'player.noHeadroom', 'door.needTicket', 'door.noPower', 'door.needKey', 'door.latched', 'door.sealed', 'door.crewOnly', 'door.outside', 'door.unlocked',
  'inventory.full', 'inventory.cannotUse', 'inventory.calm', 'breaker.empty', 'drawer.stuck', 'ledger.missing', 'musicbox.empty', 'bells.silent', 'bells.wrong',
  'puzzle.wrong', 'hide.occupied', 'saved', 'caught', 'loop',
] as const;
export type NoticeId = (typeof NOTICE_IDS)[number];

export const SPEAKER_IDS = ['ren', 'oldwoman', 'child', 'waiter', 'conductor', 'nurse', 'yui', 'pa', 'sayo'] as const;
export type SpeakerId = (typeof SPEAKER_IDS)[number];

export type SoundId =
  | 'bang' | 'bell' | 'boot1' | 'boot2' | 'brake' | 'breath' | 'buzz' | 'cloth' | 'creak' | 'croak' | 'door_close' | 'door_locked' | 'door_open' | 'drawer' | 'glass'
  | 'heartbeat' | 'horn' | 'inhale' | 'knock' | 'note1' | 'note2' | 'note3' | 'note4' | 'pa_chime' | 'paper' | 'phone' | 'pickup' | 'power_up' | 'punch' | 'ringing' | 'run' | 'scream' | 'shriek' | 'shriek2' | 'shriek3' | 'shriek4' | 'slam'
  | 'sob' | 'stab' | 'step1' | 'step2' | 'step3' | 'step4' | 'sting' | 'swell' | 'switch' | 'ui_confirm' | 'ui_move' | 'unlock';
export type LoopId = 'train' | 'tunnel' | 'drone' | 'whispers';

/** Faces that arrive without warning. */
export const STARTLE_IDS = ['inFace', 'behind', 'rush', 'hanging', 'windowSlam', 'approach', 'ceiling', 'decoy', 'doorway'] as const;
export type StartleId = (typeof STARTLE_IDS)[number];
export const isStartle = (id: HorrorId): id is StartleId => (STARTLE_IDS as readonly string[]).includes(id);

/** Things that happen to the player. Some are scripted, the rest are picked by the event director. */
export const HORROR_IDS = [
  ...STARTLE_IDS,
  'surge', 'blackout', 'headsTurn', 'shuffle', 'vanish', 'knock', 'windowFace', 'phoneRing', 'doorSlam', 'whisper', 'straps', 'apparition', 'bodies', 'brake', 'hush',
] as const;
export type HorrorId = (typeof HORROR_IDS)[number];
