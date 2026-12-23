import type { DoorId } from '../world/layout';
import { DIALOGUES, type DialogueId, type DialogueNode, type LineId, type ReplyId } from './content/dialogues';
import { DOOR_LOCKS } from './content/doors';
import { CHAPTER_ENTRY } from './content/chapters';
import { ITEMS } from './content/items';
import { PROPS } from './content/props';
import { PUZZLES, type PuzzleAnswer } from './content/puzzles';
import {
  CHAPTER_IDS, DOCUMENT_IDS,
  type AchievementId, type CarId, type ChapterId, type ChoiceId, type DocumentId, type EndingId, type FlagId, type HorrorId, type ItemId, type NoticeId,
  type PromptId, type PropId, type PuzzleId, type SoundId, type SpeakerId,
} from './ids';
import { addDocuments, objectiveOf, type GameState } from './state';

export type Modal =
  | { kind: 'dialogue'; speaker: SpeakerId; line: LineId; replies: { id: ReplyId }[] }
  | { kind: 'document'; id: DocumentId; isNew: boolean }
  | { kind: 'puzzle'; id: PuzzleId }
  | { kind: 'inventory' };

/** What the story asks of the world and the screen. */
export type StoryEvent =
  | { type: 'state' }
  | { type: 'modal'; modal: Modal | null }
  | { type: 'notice'; id: NoticeId }
  | { type: 'subtitle'; speaker: SpeakerId; line: LineId }
  | { type: 'sound'; id: SoundId; prop?: PropId }
  | { type: 'horror'; id: HorrorId }
  | { type: 'door'; id: DoorId }
  | { type: 'chapter'; id: ChapterId }
  | { type: 'document'; id: DocumentId }
  | { type: 'achievement'; id: AchievementId }
  | { type: 'checkpoint' }
  | { type: 'ending'; id: EndingId }
  | { type: 'gameOver' };

/** The verbs that story content may use. */
export interface StoryContext {
  readonly state: Readonly<GameState>;
  has(flag: FlagId): boolean;
  set(flag: FlagId): void;
  holds(item: ItemId): boolean;
  /** False when all six slots are taken. */
  give(item: ItemId): boolean;
  take(item: ItemId): void;
  read(document: DocumentId): void;
  talk(dialogue: DialogueId): void;
  open(puzzle: PuzzleId): void;
  choose(choice: ChoiceId, value: string): void;
  notice(id: NoticeId): void;
  say(speaker: SpeakerId, line: LineId): void;
  sound(id: SoundId, prop?: PropId): void;
  horror(id: HorrorId): void;
  unlock(door: DoorId): void;
  calm(amount: number): void;
  achieve(id: AchievementId): void;
  checkpoint(): void;
  end(id: EndingId): void;
}

/** Runs the story. Knows nothing about graphics, so whole playthroughs run in tests. */
export class Story implements StoryContext {
  private current: Modal | null = null;
  private node: DialogueNode | null = null;
  private dialogue: DialogueId | null = null;
  private finished = false;
  private begun = false;

  constructor(
    readonly state: GameState,
    private readonly emit: (event: StoryEvent) => void,
  ) {}

  get modal(): Modal | null {
    return this.current;
  }

  get over(): boolean {
    return this.finished;
  }

  // ------------------------------------------------------------ what the player does

  /** The first moment of play. Says where we are, unless a save is being continued. */
  begin(): void {
    if (this.begun) return;
    this.begun = true;
    if (this.state.playSeconds > 0) return;
    this.emit({ type: 'chapter', id: this.state.chapter });
    if (this.state.chapter === 'prologue') this.say('ren', 'ren.wake');
  }

  /** Null while there is nothing to do with it, or it is not there. */
  prompt(id: PropId): PromptId | null {
    return this.visible(id) ? PROPS[id].prompt(this) : null;
  }

  visible(id: PropId): boolean {
    return PROPS[id].present?.(this) ?? true;
  }

  use(id: PropId): void {
    if (this.current || this.finished || this.prompt(id) === null) return;
    PROPS[id].use(this);
  }

  doorLocked(id: DoorId): boolean {
    const lock = DOOR_LOCKS[id];
    return lock !== undefined && !lock.opened(this);
  }

  /** Tries a door. True when it may slide open. */
  tryDoor(id: DoorId): boolean {
    const lock = DOOR_LOCKS[id];
    if (!lock || lock.opened(this)) return true;
    if (lock.key?.(this)) {
      this.unlock(id);
      return true;
    }
    this.sound('door_locked');
    this.notice(lock.notice);
    return false;
  }

  enterCar(car: CarId): void {
    if (this.state.place.car === car) return;
    this.state.place.car = car;
    const next = CHAPTER_ENTRY.find((c) => c.car === car && c.from === this.state.chapter && c.when(this));
    if (next) this.startChapter(next.to);
    this.changed();
  }

  reply(index: number): void {
    if (this.current?.kind !== 'dialogue' || !this.node) return;
    const options = this.replies(this.node);
    if (options.length === 0) {
      this.goTo(this.node.next);
      return;
    }
    const picked = options[index];
    if (!picked) return;
    picked.effect?.(this);
    // An effect may have opened something else or ended the game.
    if (this.current?.kind === 'dialogue') this.goTo(picked.next);
  }

  solve(answer: PuzzleAnswer): boolean {
    if (this.current?.kind !== 'puzzle' || this.current.id !== answer.id) return false;
    const puzzle = PUZZLES[answer.id];
    if (!puzzle.correct(answer)) {
      this.notice(answer.id === 'bells' ? 'bells.wrong' : 'puzzle.wrong');
      this.sound('door_locked');
      return false;
    }
    this.closeModal();
    puzzle.solved(this);
    this.changed();
    return true;
  }

  openInventory(): void {
    if (!this.current && !this.finished) this.show({ kind: 'inventory' });
  }

  /** Uses an item straight from the bag. Items for a particular place say so instead. */
  useItem(item: ItemId): boolean {
    if (!this.holds(item)) return false;
    const used = ITEMS[item].use?.(this) ?? false;
    if (!used) this.notice(item === 'omamori' ? 'inventory.calm' : 'inventory.cannotUse');
    this.changed();
    return used;
  }

  closeModal(): void {
    if (!this.current || this.current.kind === 'dialogue') return;
    this.show(null);
  }

  /** Something took hold of the player. */
  caught(): void {
    if (this.finished) return;
    this.state.timesCaught++;
    this.set('caught');
    this.notice('caught');
    this.calm(-34);
  }

  // ------------------------------------------------------------ StoryContext

  has(flag: FlagId): boolean {
    return this.state.flags[flag] === true;
  }

  set(flag: FlagId): void {
    this.state.flags[flag] = true;
    this.changed();
  }

  holds(item: ItemId): boolean {
    return this.state.inventory.includes(item);
  }

  give(item: ItemId): boolean {
    const slot = this.state.inventory.indexOf(null);
    if (slot < 0) {
      this.notice('inventory.full');
      return false;
    }
    this.state.inventory[slot] = item;
    this.sound('pickup');
    this.changed();
    return true;
  }

  take(item: ItemId): void {
    const slot = this.state.inventory.indexOf(item);
    if (slot >= 0) this.state.inventory[slot] = null;
    this.changed();
  }

  read(id: DocumentId): void {
    const isNew = !this.state.documents.includes(id);
    if (isNew) {
      addDocuments(this.state, id);
      this.emit({ type: 'document', id });
      if (this.state.documents.length === DOCUMENT_IDS.length) this.achieve('archivist');
    }
    this.sound('paper');
    this.show({ kind: 'document', id, isNew });
    this.changed();
  }

  talk(id: DialogueId): void {
    this.dialogue = id;
    this.goTo(DIALOGUES[id].start);
  }

  open(id: PuzzleId): void {
    this.show({ kind: 'puzzle', id });
  }

  choose(choice: ChoiceId, value: string): void {
    this.state.choices[choice] = value;
  }

  notice(id: NoticeId): void {
    this.emit({ type: 'notice', id });
  }

  say(speaker: SpeakerId, line: LineId): void {
    this.emit({ type: 'subtitle', speaker, line });
  }

  sound(id: SoundId, prop?: PropId): void {
    this.emit(prop ? { type: 'sound', id, prop } : { type: 'sound', id });
  }

  horror(id: HorrorId): void {
    this.emit({ type: 'horror', id });
  }

  unlock(door: DoorId): void {
    this.sound('unlock');
    this.notice('door.unlocked');
    this.emit({ type: 'door', id: door });
    this.changed();
  }

  calm(amount: number): void {
    if (this.finished) return;
    this.state.sanity = Math.min(100, Math.max(0, this.state.sanity + amount));
    if (this.state.sanity > 0) return;
    this.finished = true;
    this.show(null);
    this.emit({ type: 'gameOver' });
  }

  achieve(id: AchievementId): void {
    this.emit({ type: 'achievement', id });
  }

  checkpoint(): void {
    this.emit({ type: 'checkpoint' });
  }

  end(id: EndingId): void {
    if (this.finished) return;
    this.finished = true;
    this.show(null);
    this.achieve(`end_${id}`);
    if (this.state.timesCaught === 0) this.achieve('untouched');
    this.emit({ type: 'ending', id });
  }

  get objective() {
    return objectiveOf(this.state);
  }

  // ------------------------------------------------------------ inside

  private startChapter(id: ChapterId): void {
    if (CHAPTER_IDS.indexOf(id) <= CHAPTER_IDS.indexOf(this.state.chapter)) return;
    this.state.chapter = id;
    this.emit({ type: 'chapter', id });
    CHAPTER_ENTRY.find((c) => c.to === id)?.enter?.(this);
    this.checkpoint();
  }

  private replies(node: DialogueNode) {
    return (node.replies ?? []).filter((r) => r.when?.(this) ?? true);
  }

  private goTo(id: string | undefined): void {
    const nodes = this.dialogue ? DIALOGUES[this.dialogue].nodes : null;
    const node = id && nodes ? nodes[id] : undefined;
    if (!node) {
      const finished = this.dialogue;
      this.dialogue = this.node = null;
      this.show(null);
      if (finished) DIALOGUES[finished].after?.(this);
      this.changed();
      return;
    }
    this.node = node;
    node.effect?.(this);
    if (this.finished) return;
    this.show({ kind: 'dialogue', speaker: node.speaker, line: node.line, replies: this.replies(node).map((r) => ({ id: r.id })) });
  }

  private show(modal: Modal | null): void {
    this.current = modal;
    this.emit({ type: 'modal', modal });
  }

  private changed(): void {
    this.emit({ type: 'state' });
  }
}
