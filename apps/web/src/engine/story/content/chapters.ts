import type { CarId, ChapterId } from '../ids';
import type { StoryContext } from '../Story';

export interface ChapterEntry {
  from: ChapterId;
  to: ChapterId;
  /** Walking into this carriage begins the chapter. */
  car: CarId;
  when(ctx: StoryContext): boolean;
  enter?(ctx: StoryContext): void;
}

export const CHAPTER_ENTRY: readonly ChapterEntry[] = [
  { from: 'prologue', to: 'ch1', car: 'passengerB', when: (c) => c.has('ticketBought'), enter: (c) => { c.horror('surge'); c.sound('pa_chime'); c.say('pa', 'pa.ch1'); } },
  { from: 'ch1', to: 'ch2', car: 'dining', when: (c) => c.has('power'), enter: (c) => { c.sound('pa_chime'); c.say('pa', 'pa.ch2'); } },
  { from: 'ch2', to: 'ch3', car: 'storage', when: (c) => c.has('storageKeyTaken'), enter: (c) => { c.horror('doorSlam'); c.say('ren', 'ren.storage'); } },
  { from: 'ch3', to: 'ch4', car: 'medical', when: (c) => c.has('lostReturned'), enter: (c) => { c.sound('sob', 'm.woman'); c.say('ren', 'ren.medical'); } },
  { from: 'ch4', to: 'ch5', car: 'lastCar', when: (c) => c.has('bellsRung'), enter: (c) => { c.sound('horn'); c.say('pa', 'pa.ch5'); } },
  { from: 'ch5', to: 'finale', car: 'firstClass', when: (c) => c.has('crewKeyTaken'), enter: (c) => { c.sound('swell'); c.say('ren', 'ren.first'); } },
];
