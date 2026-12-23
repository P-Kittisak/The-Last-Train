import type { PuzzleId } from '../ids';
import type { StoryContext } from '../Story';

export const STATIONS = ['shirakawa', 'mizuho', 'tsukimidai', 'yunosato', 'kurotsuki', 'asagiri'] as const;
export type StationId = (typeof STATIONS)[number];

export type PuzzleAnswer =
  | { id: 'ticket'; station: StationId; date: [year: number, month: number, day: number]; oneWay: boolean }
  | { id: 'clock'; hour: number; minute: number }
  | { id: 'bells'; order: readonly number[] };

/** The lullaby as bell numbers: two falling phrases that never quite finish. */
export const LULLABY = [3, 2, 1, 2, 4, 3, 1] as const;
/** The night of the last timetable: Showa 61. */
export const LAST_SERVICE = [61, 12, 23] as const;
export const LAST_ORDER = { hour: 11, minute: 47 } as const;

interface PuzzleRule {
  correct(answer: PuzzleAnswer): boolean;
  solved(ctx: StoryContext): void;
}

export const PUZZLES: Readonly<Record<PuzzleId, PuzzleRule>> = {
  ticket: {
    correct: (a) => a.id === 'ticket' && a.station === 'kurotsuki' && a.oneWay && LAST_SERVICE.every((v, i) => a.date[i] === v),
    solved(ctx) {
      if (!ctx.give('ticket')) return;
      ctx.set('ticketBought');
      ctx.sound('punch', 'a.machine');
      ctx.achieve('first_ticket');
      ctx.say('ren', 'ren.ticket');
      ctx.horror('knock');
      ctx.checkpoint();
    },
  },
  clock: {
    correct: (a) => a.id === 'clock' && a.hour % 12 === LAST_ORDER.hour && a.minute === LAST_ORDER.minute,
    solved(ctx) {
      ctx.set('clockSet');
      ctx.sound('bell', 'd.clock');
      ctx.achieve('midnight');
      ctx.horror('blackout');
      ctx.say('waiter', 'waiter.lastorder');
      ctx.checkpoint();
    },
  },
  bells: {
    correct: (a) => a.id === 'bells' && a.order.length === LULLABY.length && LULLABY.every((v, i) => a.order[i] === v),
    solved(ctx) {
      ctx.set('bellsRung');
      ctx.achieve('lullaby');
      ctx.unlock('medical.rear');
      ctx.horror('bodies');
      ctx.checkpoint();
    },
  },
};
