import { clamp } from '../core/math';
import { isStartle, type CarId, type HorrorId, type StartleId } from '../story/ids';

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
  hidden: boolean;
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
/** With an aisle long enough for somebody to come down it. */
const LONG: readonly CarId[] = ['passengerA', 'passengerB', 'dining', 'storage', 'medical', 'lastCar', 'firstClass'];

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
  hush: { weight: 1.6, cooldown: 90, tension: 0.05 },
  inFace: { weight: 1.6, cooldown: 170, tension: 0.5 },
  behind: { weight: 2.4, cooldown: 170, tension: 0.4 },
  rush: { weight: 2, cooldown: 220, tension: 0.6, cars: LONG, when: (m) => !m.hidden },
  hanging: { weight: 2, cooldown: 220, tension: 0.55, when: (m) => !m.still },
  approach: { weight: 2.2, cooldown: 220, tension: 0.6, cars: LONG, when: (m) => !m.hidden },
  ceiling: { weight: 1.8, cooldown: 240, tension: 0.6, cars: LONG, when: (m) => !m.hidden },
  decoy: { weight: 2.2, cooldown: 200, tension: 0.55, when: (m) => !m.hidden },
  windowSlam: { weight: 2.4, cooldown: 170, tension: 0.5, cars: ['passengerA', 'passengerB', 'dining', 'lastCar', 'firstClass'], when: (m) => !m.still },
  bodies: { weight: 2.5, cooldown: 55, tension: 0.35, cars: ['medical'] },
};

/**
 * Startles work on somebody who has stopped expecting them, so they wait for quiet. How long
 * is anybody's guess: usually minutes, but now and then the next one follows on the heels of the last.
 */
const STARTLE = { first: [70, 130], apart: [60, 170], soon: [26, 50], soonChance: 0.25, urge: 2.2, calm: 0.42, chance: { inFace: 0.4, doorway: 0.35 } } as const;
/** Sometimes the silence was a warning after all. */
const AFTER_HUSH = { chance: 0.4, wait: [2.2, 5] } as const;
const LOOK_AGAIN = 1;
/** Quiet time that must follow every event. */
const BREATHER: [min: number, max: number] = [13, 30];

/** Decides when something happens. Scares come when it has been quiet, never on top of a chase. */
export class EventDirector {
  /** 0 calm, 1 unbearable. */
  tension = 0.2;
  private clock = 0;
  private next = 18;
  private nextStartle: number;
  private lastStartle: HorrorId | null = null;
  /** When the silence ends badly, or null. */
  private followUp: number | null = null;
  private readonly last = new Map<HorrorId, number>();

  constructor(
    private readonly random: () => number,
    private readonly trigger: (id: HorrorId) => void,
  ) {
    this.nextStartle = this.between(STARTLE.first);
  }

  /** Tells the director about a scripted event, so it does not repeat it straight away. */
  note(id: HorrorId): void {
    this.last.set(id, this.clock);
    this.tension = clamp(this.tension + (RULES[id]?.tension ?? 0.3), 0, 1);
    this.next = Math.max(this.next, this.clock + BREATHER[0]);
    if (!isStartle(id)) return;
    this.lastStartle = id;
    this.nextStartle = this.clock + this.between(this.random() < STARTLE.soonChance ? STARTLE.soon : STARTLE.apart);
  }

  /** Whether something should be waiting behind the paper the player is about to lower, or behind the door they open. */
  ambush(mood: Pick<Mood, 'hunted'>, id: StartleId & keyof typeof STARTLE.chance = 'inFace'): boolean {
    if (mood.hunted || this.clock < this.nextStartle || this.random() > STARTLE.chance[id]) return false;
    this.note(id);
    return true;
  }

  private between([min, max]: readonly [number, number]): number {
    return min + this.random() * (max - min);
  }

  update(step: number, mood: Mood): void {
    this.clock += step;
    const pull = mood.hunted ? 1 : mood.nearest < 7 ? 0.7 : 0.1 + (1 - mood.sanity / 100) * 0.3;
    this.tension += (pull - this.tension) * Math.min(1, step * (pull > this.tension ? 0.6 : 0.05));
    if (this.followUp !== null && this.clock > this.followUp) {
      this.followUp = null;
      if (mood.hunted) return;
      this.note('inFace');
      this.trigger('inFace');
    }
    if (this.clock < this.next) return;
    this.next = this.clock + LOOK_AGAIN;
    if (mood.hunted || this.tension > 0.62) return;
    const options = (Object.entries(RULES) as [HorrorId, EventRule][]).filter(
      ([id, rule]) =>
        this.clock - (this.last.get(id) ?? -Infinity) > rule.cooldown &&
        (!isStartle(id) || (id !== this.lastStartle && this.clock > this.nextStartle && this.tension < STARTLE.calm)) &&
        (!rule.cars || rule.cars.includes(mood.car)) &&
        (rule.when?.(mood) ?? true),
    );
    // Once one is due, it does not queue behind every creak and whisper.
    const weight = ([id, rule]: [HorrorId, EventRule]): number => rule.weight * (isStartle(id) ? STARTLE.urge : 1);
    let pick = this.random() * options.reduce((sum, option) => sum + weight(option), 0);
    const chosen = options.find((option) => (pick -= weight(option)) <= 0);
    if (!chosen) return;
    this.note(chosen[0]);
    this.next = this.clock + this.between(BREATHER);
    this.trigger(chosen[0]);
    if (chosen[0] === 'hush' && this.clock > this.nextStartle && this.random() < AFTER_HUSH.chance) this.followUp = this.clock + this.between(AFTER_HUSH.wait);
  }
}
