import type { DoorId } from '../../world/layout';
import type { NoticeId } from '../ids';
import type { StoryContext } from '../Story';

export interface DoorLock {
  opened(ctx: StoryContext): boolean;
  /** Spends or shows whatever opens the lock; true when it worked. */
  key?(ctx: StoryContext): boolean;
  notice: NoticeId;
}

const byFlag = (flag: Parameters<StoryContext['has']>[0], notice: NoticeId): DoorLock => ({ opened: (c) => c.has(flag), notice });

/** Doors that are not listed are never locked. */
export const DOOR_LOCKS: Readonly<Partial<Record<DoorId, DoorLock>>> = {
  'passengerA.rear': { opened: (c) => c.holds('ticket'), notice: 'door.needTicket' },
  'passengerB.rear': byFlag('power', 'door.noPower'),
  'dining.rear': byFlag('storageKeyTaken', 'door.needKey'),
  'storage.rear': byFlag('lostReturned', 'door.latched'),
  'medical.rear': byFlag('bellsRung', 'door.sealed'),
  'passengerA.front': byFlag('crewKeyTaken', 'door.crewOnly'),
  'lastCar.rear': { opened: () => false, notice: 'door.outside' },
};
