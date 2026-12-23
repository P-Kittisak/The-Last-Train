import { clamp } from '../core/math';
import { isStartle, type CarId, type HorrorId } from '../story/ids';

/** What the director watches to judge how tense things already are. */
export interface Mood {
  car: CarId;
  sanity: number;
  /** A ghost is hunting the player. */
  hunted: boolean;
  /** Metres to the nearest ghost, or Infinity. */
  nearest: number;
  torch: boolean;
  /** Standing still or hiding. */
  still: boolean;
}

interface EventRule {
  weight: number;
  /** Seconds before the same event may happen again. */
  cooldown: number;
  tension: number;
  cars?: readonly CarId[];
  when?(mood: Mood): boolean;
}

const SEATED: readonly CarId[] = ['passengerA', 'passengerB', 'lastCar'];

const RULES: Readonly<Partial<Record<HorrorId, EventRule>>> = {
  surge: { weight: 2, cooldown: 45, tension: 0.15 },
  blackout: { weight: 1, cooldown: 130, tension: 0.4, when: (m) => m.sanity < 80 },
  headsTurn: { weight: 2.5, cooldown: 70, tension: 0.35, cars: SEATED },
  shuffle: { weight: 3, cooldown: 40, tension: 0.1, cars: SEATED },
  vanish: { weight: 1.5, cooldown: 60, tension: 0.1 },
  knock: { weight: 2, cooldown: 60, tension: 0.25, when: (m) => m.still },
  windowFace: { weight: 1.4, cooldown: 110, tension: 0.45, cars: ['passengerA', 'passengerB', 'dining', 'lastCar', 'firstClass'] },
  phoneRing: { weight: 0.7, cooldown: 180, tension: 0.35, cars: ['passengerA', 'passengerB', 'firstClass'] },
  doorSlam: { weight: 1.3, cooldown: 80, tension: 0.35 },
  whisper: { weight: 2.5, cooldown: 45, tension: 0.2 },
  straps: { weight: 2, cooldown: 50, tension: 0.2, cars: ['passengerA', 'passengerB', 'lastCar'] },
  apparition: { weight: 0.9, cooldown: 120, tension: 0.5, when: (m) => m.sanity < 65 },
  behind: { weight: 3, cooldown: 200, tension: 0.4 },
  rush: { weight: 2.6, cooldown: 260, tension: 0.6, cars: ['passengerA', 'passengerB', 'dining', 'storage', 'medical', 'lastCar', 'firstClass'] },
  hanging: { weight: 2, cooldown: 280, tension: 0.55, when: (m) => !m.still },
  windowSlam: { weight: 3, cooldown: 200, tension: 0.5, cars: ['passengerA', 'passengerB', 'dining', 'lastCar', 'firstClass'], when: (m) => !m.still },
  bodies: { weight: 2.5, cooldown: 55, tension: 0.35, cars: ['medical'] },
};

/** Startles work on somebody who has stopped expecting them, so they are rare and wait for quiet. */
const STARTLE = { first: 80, apart: [85, 190], calm: 0.4, whileReading: 0.4 } as const;
const LOOK_AGAIN = 1;
/** Quiet time that must follow every event. */
const BREATHER: [min: number, max: number] = [13, 30];

/** Decides when something happens. Scares come when it has been quiet, never on top of a chase. */
export class EventDirector {
  /** 0 calm, 1 unbearable. */
  tension = 0.2;
  private clock = 0;
  private next = 18;
  private nextStartle: number = STARTLE.first;
  private readonly last = new Map<HorrorId, number>();

  constructor(
    private readonly random: () => number,
    private readonly trigger: (id: HorrorId) => void,
  ) {}

  /** Tells the director about a scripted event, so it does not repeat it straight away. */
  note(id: HorrorId): void {
    this.last.set(id, this.clock);
    this.tension = clamp(this.tension + (RULES[id]?.tension ?? 0.3), 0, 1);
    this.next = Math.max(this.next, this.clock + BREATHER[0]);
    if (isStartle(id)) this.nextStartle = this.clock + STARTLE.apart[0] + this.random() * (STARTLE.apart[1] - STARTLE.apart[0]);
  }

  /** Whether something should be waiting behind the paper the player is about to lower. */
  ambush(mood: Pick<Mood, 'hunted'>): boolean {
    if (mood.hunted || this.clock < this.nextStartle || this.random() > STARTLE.whileReading) return false;
    this.note('inFace');
    return true;
  }

  update(step: number, mood: Mood): void {
    this.clock += step;
    const pull = mood.hunted ? 1 : mood.nearest < 7 ? 0.7 : 0.1 + (1 - mood.sanity / 100) * 0.3;
    this.tension += (pull - this.tension) * Math.min(1, step * (pull > this.tension ? 0.6 : 0.05));
    if (this.clock < this.next) return;
    this.next = this.clock + LOOK_AGAIN;
    if (mood.hunted || this.tension > 0.62) return;
    const options = (Object.entries(RULES) as [HorrorId, EventRule][]).filter(
      ([id, rule]) =>
        this.clock - (this.last.get(id) ?? -Infinity) > rule.cooldown &&
        (!isStartle(id) || (this.clock > this.nextStartle && this.tension < STARTLE.calm)) &&
        (!rule.cars || rule.cars.includes(mood.car)) &&
        (rule.when?.(mood) ?? true),
    );
    let pick = this.random() * options.reduce((sum, [, rule]) => sum + rule.weight, 0);
    const chosen = options.find(([, rule]) => (pick -= rule.weight) <= 0);
    if (!chosen) return;
    this.note(chosen[0]);
    this.next = this.clock + BREATHER[0] + this.random() * (BREATHER[1] - BREATHER[0]);
    this.trigger(chosen[0]);
  }
}
