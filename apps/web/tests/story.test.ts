import { describe, expect, it } from 'vitest';
import { DIALOGUES, DIALOGUE_IDS, LINE_IDS, REPLY_IDS, type ReplyId } from '../src/engine/story/content/dialogues';
import { LULLABY } from '../src/engine/story/content/puzzles';
import { ACHIEVEMENT_IDS, CHAPTER_IDS, DOCUMENT_IDS, LOST_ITEMS, PROP_IDS, type CarId, type EndingId, type PropId } from '../src/engine/story/ids';
import { createState, INVENTORY_SLOTS, objectiveOf, stateAtChapter, type GameState } from '../src/engine/story/state';
import { Story, type StoryEvent } from '../src/engine/story/Story';
import type { DoorId } from '../src/engine/world/layout';

/** Plays the real story through its public verbs, the way the world and the screens do. */
class Playthrough {
  readonly log: StoryEvent[] = [];
  readonly story: Story;

  constructor(state: GameState = createState()) {
    this.story = new Story(state, (e) => this.log.push(e));
  }

  use(...ids: PropId[]): this {
    for (const id of ids) {
      expect(this.story.prompt(id), `${id} should be usable (objective ${this.story.objective})`).not.toBeNull();
      this.story.use(id);
      this.story.closeModal();
    }
    return this;
  }

  /** Talks until the conversation ends, picking the given replies on the way. */
  talk(id: PropId, ...picks: ReplyId[]): this {
    this.story.use(id);
    return this.answer(...picks);
  }

  answer(...picks: ReplyId[]): this {
    const left = [...picks];
    for (let guard = 0; this.story.modal?.kind === 'dialogue'; guard++) {
      if (guard > 40) throw new Error('This conversation never ends');
      const { replies } = this.story.modal;
      const wanted = replies.findIndex((r) => r.id === left[0]);
      if (wanted >= 0) left.shift();
      this.story.reply(Math.max(0, wanted));
    }
    expect(left).toEqual([]);
    return this;
  }

  through(door: DoorId, car: CarId): this {
    expect(this.story.tryDoor(door), `${door} should open (objective ${this.story.objective})`).toBe(true);
    this.story.enterCar(car);
    return this;
  }

  ending(): EndingId | null {
    const last = this.log.find((e) => e.type === 'ending');
    return last?.type === 'ending' ? last.id : null;
  }

  achievements(): string[] {
    return this.log.flatMap((e) => (e.type === 'achievement' ? [e.id] : []));
  }

  // ---------------------------------------------------------- chapters
  prologue(): this {
    expect(this.story.tryDoor('passengerA.rear')).toBe(false);
    this.use('a.phone').talk('a.oldwoman', 'oldwoman.sister', 'oldwoman.kind').use('a.map', 'a.fare', 'a.oldticket');
    this.story.use('a.machine');
    expect(this.story.solve({ id: 'ticket', station: 'kurotsuki', date: [61, 12, 24], oneWay: true })).toBe(false);
    expect(this.story.solve({ id: 'ticket', station: 'kurotsuki', date: [61, 12, 23], oneWay: true })).toBe(true);
    return this.through('passengerA.rear', 'passengerB');
  }
  noShadows(): this {
    this.story.talk('inspection');
    this.answer('conductor.askYui').talk('b.child', 'child.lady').use('b.newspaper');
    this.use('b.breaker');
    expect(this.story.has('power')).toBe(false);
    return this.use('b.fuse', 'b.breaker').through('passengerB.rear', 'dining');
  }
  dining(): this {
    this.use('d.drawer');
    expect(this.story.holds('storage_key')).toBe(false);
    this.talk('d.waiter', 'waiter.refuse').use('d.slip');
    this.story.use('d.clock');
    expect(this.story.solve({ id: 'clock', hour: 11, minute: 47 })).toBe(true);
    return this.use('d.drawer').through('dining.rear', 'storage');
  }
  storage(): this {
    this.use('s.ledger', 's.tag', 's.letter', 's.comb');
    for (const item of LOST_ITEMS) this.use(`s.${item}`);
    return this.use('s.ledger').through('storage.rear', 'medical');
  }
  medical(comb: boolean): this {
    this.use('m.log', 'm.lullaby').talk('m.intercom', 'nurse.truth');
    if (comb) this.talk('m.woman', 'woman.give');
    this.story.use('m.musicbox');
    expect(this.story.solve({ id: 'bells', order: [1, 2, 3] })).toBe(false);
    expect(this.story.solve({ id: 'bells', order: LULLABY })).toBe(true);
    return this.through('medical.rear', 'lastCar');
  }
  lastCar(): this {
    this.use('l.diary', 'l.manifest').talk('l.yui', 'yui.promise').use('l.hook');
    for (const car of ['medical', 'storage', 'dining', 'passengerB', 'passengerA'] as const) this.story.enterCar(car);
    return this.through('passengerA.front', 'firstClass');
  }
  cab(reply: ReplyId): this {
    this.use('f.portrait', 'f.orders').through('firstClass.front', 'cab');
    return this.talk('c.conductor', reply);
  }
  all(comb: boolean, reply: ReplyId): this {
    return this.prologue().noShadows().dining().storage().medical(comb).lastCar().cab(reply);
  }
}

describe('the whole story', () => {
  it.each([
    ['final.brake', 'normal'], ['final.seat', 'bad'], ['final.name', 'true'], ['final.cap', 'secret'],
  ] as const)('reaches an ending through %s', (reply, ending) => {
    const run = new Playthrough().all(true, reply);
    expect(run.ending()).toBe(ending);
    expect(run.story.over).toBe(true);
    expect(run.achievements()).toContain(`end_${ending}`);
    expect(run.story.state.documents).toHaveLength(DOCUMENT_IDS.length);
  });

  it('visits every chapter in order and unlocks every other achievement on the way', () => {
    const run = new Playthrough().all(true, 'final.brake');
    expect(run.log.flatMap((e) => (e.type === 'chapter' ? [e.id] : []))).toEqual(CHAPTER_IDS.slice(1));
    const endings = ACHIEVEMENT_IDS.filter((a) => a.startsWith('end_') && a !== 'end_normal');
    expect(new Set(run.achievements())).toEqual(new Set(ACHIEVEMENT_IDS.filter((a) => !endings.includes(a))));
  });

  it('hides the last two choices from a player who has not earned them', () => {
    const run = new Playthrough(stateAtChapter('finale'));
    run.story.enterCar('cab');
    run.story.use('c.conductor');
    while (run.story.modal?.kind === 'dialogue' && run.story.modal.replies.length === 0) run.story.reply(0);
    expect(run.story.modal).toMatchObject({ replies: [{ id: 'final.brake' }, { id: 'final.seat' }] });
  });

  it.each(CHAPTER_IDS)('can be played on from the start of %s', (chapter) => {
    const run = new Playthrough(stateAtChapter(chapter));
    const steps = [
      () => run.prologue(), () => run.noShadows(), () => run.dining(), () => run.storage(), () => run.medical(true), () => run.lastCar(), () => run.cab('final.brake'),
    ];
    for (const step of steps.slice(CHAPTER_IDS.indexOf(chapter))) step();
    expect(run.ending()).toBe('normal');
  });

  it('always has something to do next', () => {
    for (const chapter of CHAPTER_IDS) expect(objectiveOf(stateAtChapter(chapter))).toBeTruthy();
  });
});

describe('story rules', () => {
  it('never needs more than six slots', () => {
    const run = new Playthrough();
    let most = 0;
    const count = (): void => { most = Math.max(most, run.story.state.inventory.filter(Boolean).length); };
    run.prologue(); count(); run.noShadows(); count(); run.dining(); count(); run.storage(); count(); run.medical(false); count(); run.lastCar(); count();
    expect(most).toBeLessThanOrEqual(INVENTORY_SLOTS);
  });

  it('spends the charm three times and never wastes it', () => {
    const run = new Playthrough(stateAtChapter('ch1'));
    expect(run.story.useItem('omamori')).toBe(false);
    for (let i = 0; i < 3; i++) {
      run.story.calm(-50);
      expect(run.story.useItem('omamori')).toBe(true);
    }
    expect(run.story.holds('omamori')).toBe(false);
  });

  it('ends the game once when the mind gives way, and then stays silent', () => {
    const run = new Playthrough();
    for (let i = 0; i < 4; i++) run.story.caught();
    expect(run.log.filter((e) => e.type === 'gameOver')).toHaveLength(1);
    const before = run.log.length;
    run.story.use('a.phone');
    expect(run.log).toHaveLength(before);
  });

  it('keeps found documents when a later chapter is picked, but starts a new game empty', () => {
    expect(stateAtChapter('ch4', ['orders']).documents).toContain('orders');
    expect(stateAtChapter('prologue', ['orders']).documents).toEqual([]);
  });

  it('survives being saved as JSON in the middle', () => {
    const run = new Playthrough().prologue().noShadows();
    const copy = new Playthrough(JSON.parse(JSON.stringify(run.story.state)) as GameState);
    expect(copy.dining().storage().medical(true).lastCar().cab('final.name').ending()).toBe('true');
  });
});

describe('dialogue data', () => {
  it('only points at lines that exist, and uses every line and reply', () => {
    const replies = new Set<string>();
    const spoken = new Set<string>();
    for (const id of DIALOGUE_IDS) {
      const { start, nodes } = DIALOGUES[id];
      expect(nodes[start]).toBeDefined();
      for (const node of Object.values(nodes)) {
        spoken.add(node.line);
        for (const next of [node.next, ...(node.replies ?? []).map((r) => r.next)]) if (next) expect(nodes[next], `${id} → ${next}`).toBeDefined();
        for (const reply of node.replies ?? []) replies.add(reply.id);
      }
    }
    expect(replies).toEqual(new Set(REPLY_IDS));
    const missing = LINE_IDS.filter((l) => !spoken.has(l) && !l.startsWith('ren.') && !l.startsWith('pa.') && l !== 'waiter.lastorder');
    expect(missing).toEqual([]);
  });

  it('gives every prop a prompt or a reason to be silent', () => {
    const { story } = new Playthrough();
    for (const id of PROP_IDS) expect(() => story.prompt(id)).not.toThrow();
  });
});
