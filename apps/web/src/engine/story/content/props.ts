import { LOST_ITEMS, type LostItem, type PromptId, type PropId } from '../ids';
import { lostFound } from '../state';
import type { StoryContext } from '../Story';

export interface PropRule {
  /** Whether it is there at all. */
  present?(ctx: StoryContext): boolean;
  prompt(ctx: StoryContext): PromptId | null;
  use(ctx: StoryContext): void;
}

const paper = (id: Parameters<StoryContext['read']>[0], then?: (ctx: StoryContext) => void): PropRule => ({
  prompt: () => 'read',
  use(ctx) { ctx.read(id); then?.(ctx); },
});

const person = (first: Parameters<StoryContext['talk']>[0], again: Parameters<StoryContext['talk']>[0], met: Parameters<StoryContext['has']>[0]): PropRule => ({
  prompt: () => 'talk',
  use: (ctx) => ctx.talk(ctx.has(met) ? again : first),
});

const lost = (item: LostItem): PropRule => ({
  present: (c) => !c.has(`found.${item}`),
  prompt: (c) => (c.has('ledgerRead') ? 'take' : null),
  use(ctx) {
    ctx.set(`found.${item}`);
    ctx.sound('pickup');
    ctx.say('ren', lostFound(ctx.state) === LOST_ITEMS.length ? 'ren.found' : item === 'alarm' ? 'ren.alarm' : 'ren.dark');
    if (lostFound(ctx.state) === 3) ctx.horror('behind');
    // The clock goes off in your hand; something hears it.
    if (item === 'alarm') ctx.horror('phoneRing');
  },
});

const bell = (n: 1 | 2 | 3 | 4): PropRule => ({
  prompt: (c) => (c.has('bellsRung') ? null : 'ring'),
  use(ctx) {
    if (ctx.has('cylinderPlaced')) ctx.open('bells');
    else { ctx.sound(`note${n}`, `m.bell${n}`); ctx.notice('bells.silent'); }
  },
});

export const PROPS: Readonly<Record<PropId, PropRule>> = {
  // ---------------------------------------------------------- Passenger Car A
  'a.phone': paper('note', (c) => c.set('phoneRead')),
  'a.oldwoman': person('oldwoman', 'oldwomanAgain', 'oldWomanMet'),
  'a.map': paper('routemap'),
  'a.fare': paper('fare'),
  'a.oldticket': paper('oldticket'),
  'a.machine': { prompt: (c) => (c.has('ticketBought') ? null : 'use'), use: (c) => c.open('ticket') },

  // ---------------------------------------------------------- Passenger Car B
  'b.child': { ...person('child', 'childAgain', 'childMet'), present: (c) => !c.has('crewKeyTaken') },
  'b.newspaper': paper('newspaper'),
  'b.fuse': {
    present: (c) => !c.has('fuseTaken'),
    prompt: () => 'take',
    use(ctx) { if (ctx.give('fuse')) { ctx.set('fuseTaken'); ctx.horror('headsTurn'); } },
  },
  'b.breaker': {
    prompt: (c) => (c.has('power') ? null : c.holds('fuse') ? 'use' : 'look'),
    use(ctx) {
      if (!ctx.holds('fuse')) return ctx.notice('breaker.empty');
      ctx.take('fuse');
      ctx.set('power');
      ctx.sound('power_up', 'b.breaker');
      ctx.horror('surge');
      ctx.unlock('passengerB.rear');
      ctx.checkpoint();
    },
  },

  // ---------------------------------------------------------- Dining Car
  'd.waiter': { ...person('waiter', 'waiterAgain', 'waiterMet'), present: (c) => !c.has('clockSet') },
  'd.slip': paper('kitchen'),
  'd.clock': { prompt: (c) => (c.has('clockSet') ? null : 'use'), use: (c) => c.open('clock') },
  'd.drawer': {
    prompt: (c) => (c.has('storageKeyTaken') ? null : 'open'),
    use(ctx) {
      ctx.sound('drawer', 'd.drawer');
      if (!ctx.has('clockSet')) return ctx.notice('drawer.stuck');
      if (!ctx.give('storage_key')) return;
      ctx.set('storageKeyTaken');
      ctx.horror('apparition');
    },
  },

  // ---------------------------------------------------------- Storage Car
  's.ledger': {
    prompt: (c) => (c.has('lostReturned') ? null : 'use'),
    use(ctx) {
      if (!ctx.has('ledgerRead')) { ctx.set('ledgerRead'); ctx.sound('paper'); return ctx.notice('ledger.missing'); }
      if (lostFound(ctx.state) < LOST_ITEMS.length) return ctx.notice('ledger.missing');
      if (ctx.holds('storage_key')) ctx.take('storage_key');
      if (!ctx.give('music_cylinder')) return;
      ctx.set('lostReturned');
      ctx.achieve('lost_property');
      ctx.unlock('storage.rear');
      ctx.checkpoint();
    },
  },
  's.watch': lost('watch'),
  's.camera': lost('camera'),
  's.duck': lost('duck'),
  's.alarm': lost('alarm'),
  's.gloves': lost('gloves'),
  's.comb': {
    present: (c) => !c.has('combFound'),
    prompt: () => 'take',
    use(ctx) { if (ctx.give('comb')) { ctx.set('combFound'); ctx.horror('whisper'); } },
  },
  's.tag': paper('tag'),
  's.letter': paper('letter'),

  // ---------------------------------------------------------- Medical Car
  'm.log': paper('nurse'),
  'm.lullaby': paper('lullaby'),
  'm.musicbox': {
    prompt: (c) => (c.has('cylinderPlaced') || !c.holds('music_cylinder') ? 'listen' : 'use'),
    use(ctx) {
      if (!ctx.has('cylinderPlaced')) {
        if (!ctx.holds('music_cylinder')) return ctx.notice('musicbox.empty');
        ctx.take('music_cylinder');
        ctx.set('cylinderPlaced');
      }
      ctx.open('bells');
    },
  },
  'm.bell1': bell(1),
  'm.bell2': bell(2),
  'm.bell3': bell(3),
  'm.bell4': bell(4),
  'm.intercom': { prompt: (c) => (c.has('nurseMet') ? null : 'listen'), use: (c) => c.talk('nurse') },
  'm.woman': {
    present: (c) => !c.has('combReturned') && !c.has('crewKeyTaken'),
    prompt: (c) => (c.holds('comb') ? 'give' : null),
    use: (c) => c.talk('woman'),
  },

  // ---------------------------------------------------------- Last Car
  'l.yui': { ...person('yui', 'yuiAgain', 'yuiFound'), prompt: () => 'talk' },
  'l.diary': paper('yuidiary'),
  'l.manifest': paper('manifest'),
  'l.hook': {
    present: (c) => !c.has('crewKeyTaken'),
    prompt: (c) => (c.has('yuiFound') ? 'take' : 'look'),
    use(ctx) {
      if (!ctx.has('yuiFound')) return ctx.say('ren', 'ren.dark');
      if (!ctx.give('crew_key')) return;
      ctx.set('crewKeyTaken');
      ctx.horror('blackout');
      ctx.sound('horn');
      ctx.say('ren', 'ren.hunted');
      ctx.checkpoint();
    },
  },

  // ---------------------------------------------------------- First Class and the cab
  'f.portrait': paper('portrait'),
  'f.orders': paper('orders'),
  'c.conductor': { prompt: () => 'talk', use: (c) => c.talk('final') },
};
