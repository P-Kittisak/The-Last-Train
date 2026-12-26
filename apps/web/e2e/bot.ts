import { expect, type Locator, type Page } from '@playwright/test';
import type { Game } from '../src/engine/core/Game';
import { CHAPTER_IDS, DOCUMENT_IDS, type CarId, type ChapterId, type EndingId, type PropId } from '../src/engine/story/ids';
import type { ReplyId } from '../src/engine/story/content/dialogues';
import { LULLABY } from '../src/engine/story/content/puzzles';
import type { DoorId } from '../src/engine/world/layout';
import { MESSAGES, type Locale, type MessageKey } from '../src/ui/i18n/messages';

/** Without a graphics card a single frame can take a second. */
const SLOW = process.env.CI || process.env.E2E_SOFTWARE ? 4 : 1;

export interface Setup {
  locale?: Locale;
  quality?: 'low' | 'medium' | 'high';
  /** Leaves ghosts and chance events running. */
  haunted?: boolean;
  /** Has never been here, so the trailer is offered. */
  newcomer?: boolean;
  settings?: Record<string, unknown>;
}

/** Plays the game the way a person does: looks at things, presses keys and clicks what is on the screen. */
export class Bot {
  readonly errors: string[] = [];
  readonly locale: Locale;

  private constructor(readonly page: Page, private readonly setup: Setup) {
    this.locale = setup.locale ?? 'en';
    page.setDefaultTimeout(15_000 * SLOW);
    page.on('pageerror', (e) => this.errors.push(String(e.stack ?? e)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon|kaspersky/i.test(m.text() + m.location().url)) this.errors.push(m.text());
    });
  }

  static async open(page: Page, setup: Setup = {}): Promise<Bot> {
    const bot = new Bot(page, setup);
    const settings = { locale: bot.locale, quality: setup.quality ?? 'low', ...setup.settings };
    await page.addInitScript(([value, newcomer]) => {
      if (!newcomer) localStorage.setItem('last-train.trailer', 'seen');
      if (!localStorage.getItem('last-train.settings.v1')) localStorage.setItem('last-train.settings.v1', value);
      // A test window has no mouse to capture.
      let held: Element | null = null;
      const tell = (): void => void setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')));
      Object.defineProperty(document, 'pointerLockElement', { get: () => held, configurable: true });
      Element.prototype.requestPointerLock = function (this: Element) { held = this; tell(); return Promise.resolve(); };
      Document.prototype.exitPointerLock = () => { held = null; tell(); };
    }, [JSON.stringify(settings), setup.newcomer ?? false] as const);
    await page.goto('');
    return bot;
  }

  t(key: MessageKey): string {
    return MESSAGES[this.locale][key];
  }

  button(key: MessageKey): Locator {
    return this.page.getByRole('button', { name: this.t(key), exact: true });
  }

  async newGame(): Promise<this> {
    await this.button('menu.start').click();
    return this.board();
  }

  /** Through chapter select, as somebody who has been here before. */
  async startAt(chapter: ChapterId, everyDocument = false): Promise<this> {
    const profile = { chapters: CHAPTER_IDS.slice(0, CHAPTER_IDS.indexOf(chapter) + 1), documents: everyDocument ? DOCUMENT_IDS : [] };
    await this.page.evaluate((p) => localStorage.setItem('last-train.profile', p), JSON.stringify(profile));
    await this.page.reload();
    await this.page.goto('#/chapters');
    await this.page.getByRole('button', { name: this.t(`chapter.${chapter}.name`) }).click();
    return this.board();
  }

  /** Waits for the train and steps in. */
  async board(): Promise<this> {
    await this.phase('ready', 60_000);
    const { width, height } = this.page.viewportSize()!;
    await this.page.mouse.click(width / 2, height / 2);
    await this.phase('playing');
    if (!this.setup.haunted) await this.stage((s) => { s.director.update = () => {}; for (const g of Object.values(s.threats.ghosts) as any[]) g.update = () => {}; });
    return this;
  }

  async phase(wanted: string, timeout = 10_000): Promise<void> {
    await this.page.waitForFunction((w) => (window as unknown as { __game?: Game }).__game?.currentPhase === w, wanted, { timeout: timeout * SLOW });
  }

  /** Private parts of the running train. Only for arranging a scene and for looking at results. */
  stage<T, A = undefined>(look: (stage: any, arg: A) => T, arg?: A): Promise<T> {
    return this.page.evaluate(([source, a]) => (0, eval)(`(${source})`)((window as any).__game.stage, a), [look.toString(), arg] as const) as Promise<T>;
  }

  has(flag: string): Promise<boolean> {
    return this.stage((s, f) => s.story.state.flags[f] === true, flag);
  }

  async standAt(car: CarId, x: number, z: number, yaw = 0, pitch = 0): Promise<void> {
    await this.stage((s, [c, px, pz, y, p]) => { s.player.teleport(s.worldPlace(c, px, pz), y); s.player.pitch = p; }, [car, x, z, yaw, pitch] as [CarId, number, number, number, number]);
  }

  /** Walks up to something, looks at it and presses the use key. */
  async use(...props: PropId[]): Promise<this> {
    for (const id of props) {
      await this.look(id);
      await this.interact(id);
      if (await this.page.evaluate(() => (window as any).__game.stage.story.modal?.kind === 'document')) await this.closePaper();
    }
    return this;
  }

  /** Finds a place on the floor from which the thing can be reached. */
  async look(id: PropId): Promise<void> {
    await this.page.waitForFunction(() => !(window as any).__game.stage.gripped);
    await this.stage((s) => { s.hiding = null; s.view.perch = null; });
    const found = await this.page.evaluate(async (prop) => {
      const s = (window as any).__game.stage;
      const at = s.propSpot(prop);
      const car = s.layout.cars.find((c: { z: number }) => Math.abs(at.z - c.z) < 9.6);
      // Long enough for the game to have moved and drawn, also where drawing is slow.
      const wait = (): Promise<unknown> => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 40));
      for (const back of [0, 0.5, -0.5, 0.9, -0.9, 1.3, -1.3]) for (const side of [0.05, 0.3, 0.5, -0.2]) {
        const x = Math.sign(at.x) * side; const z = Math.max(-8.6, Math.min(8.6, at.z - car.z + back));
        s.player.teleport({ x, y: 0.02, z: car.z + z });
        await wait();
        const eye = s.camera.position; const [dx, dy, dz] = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
        s.player.yaw = Math.atan2(-dx, -dz); s.player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
        await wait();
        // The thing itself must be what the crosshair rests on.
        const target = s.interaction.current?.target.center;
        if (target && Math.hypot(target.x - at.x, target.y - at.y, target.z - at.z) < 0.01) return true;
      }
      return false;
    }, id);
    expect(found, `${id} should be within reach`).toBe(true);
    await expect(this.page.getByTestId('prompt')).toBeVisible();
  }

  /** Presses the use key once the game listens. A scare holds the player still or turns the head away, so a press that meets one is made again. */
  async interact(at?: PropId): Promise<void> {
    await this.stage((s, prop) => {
      const spot = prop ? s.propSpot(prop) : null;
      const aimed = (): boolean => { const c = s.interaction.current?.target.center; return !!c && (!spot || Math.hypot(c.x - spot.x, c.y - spot.y, c.z - spot.z) < 0.01); };
      s.used = s.startled = false;
      const real = s.interaction.interact; const input = s.handleInput;
      s.interaction.interact = function (this: unknown) { if (!aimed()) { s.startled = true; return; } s.used = true; s.interaction.interact = real; s.handleInput = input; real.call(this); };
      s.handleInput = function (this: unknown, frame: { pressed: Set<string> }) { if (s.gripped && frame.pressed.has('interact')) s.startled = true; input.call(this, frame); };
    }, at);
    for (let tries = 0; tries < 5; tries++) {
      await this.page.waitForFunction(() => !(window as any).__game.stage.gripped);
      // It also turns the head away.
      if (at && tries > 0) await this.look(at);
      await this.stage((s) => { s.startled = false; });
      await this.page.keyboard.press('KeyE');
      await this.page.waitForFunction(() => { const s = (window as any).__game.stage; return s.used || s.startled; });
      if (await this.stage((s) => s.used)) return;
    }
    throw new Error('A scare met every press of the use key');
  }

  async closePaper(): Promise<void> {
    await this.button('common.close').click();
    await this.phase('playing');
  }

  /** Talks to somebody and picks the given answers by clicking them. */
  async talk(id: PropId, ...picks: ReplyId[]): Promise<this> {
    await this.look(id);
    await this.interact(id);
    return this.answer(...picks);
  }

  async answer(...picks: ReplyId[]): Promise<this> {
    const left = [...picks];
    await this.phase('modal');
    for (let guard = 0; guard < 40; guard++) {
      const now = await this.page.evaluate(() => { const g = (window as any).__game; const m = g.stage?.story?.modal; return m?.kind === 'dialogue' ? { line: m.line as string, replies: m.replies.map((r: { id: string }) => r.id) as string[] } : null; });
      if (!now) break;
      const key: MessageKey = left[0] && now.replies.includes(left[0]) ? `reply.${left.shift()!}` : now.replies.length ? `reply.${now.replies[0] as ReplyId}` : 'common.next';
      await this.button(key).click();
      await this.page.waitForFunction((line) => (window as any).__game.stage?.story?.modal?.line !== line, now.line);
    }
    expect(left, 'every answer should have been offered').toEqual([]);
    return this;
  }

  /** Opens a door by hand and walks through it. */
  async through(door: DoorId, to: CarId): Promise<this> {
    const forward = await this.approach(door);
    await this.openAhead(`${to}.${forward ? 'rear' : 'front'}` as DoorId, forward);
    await this.walk(forward, (car) => (window as any).__game.stage.story.state.place.car === car, to);
    return this;
  }

  /** Opens a door and walks into the passage behind it, up to the next leaf. True when that is towards the cab. */
  async approach(door: DoorId): Promise<boolean> {
    const forward = door.endsWith('.front');
    await this.standAt(door.split('.')[0] as CarId, 0, forward ? -7.9 : 7.9, forward ? 0 : Math.PI, -0.1);
    await this.openAhead(door, forward);
    await this.walk(forward, (id) => { const s = (window as any).__game.stage; return Math.abs(s.player.feet.z - s.door(id).spec.z) > 0.35 && Math.sign(s.player.feet.z - s.door(id).spec.z) === (id.endsWith('.front') ? -1 : 1); }, door);
    return forward;
  }

  private async openAhead(door: DoorId, forward: boolean): Promise<void> {
    if (await this.stage((s, id) => s.door(id).motion.state === 'open', door)) return;
    // The story opens some doors by itself, and then the key would shut them again.
    await expect(async () => {
      await this.page.waitForFunction(() => !(window as any).__game.stage.gripped);
      await this.stage((s, yaw) => { s.player.yaw = yaw; s.player.pitch = -0.1; }, forward ? 0 : Math.PI);
      if (await this.stage((s, id) => s.door(id).motion.shut, door)) {
        // Until the next picture the key still belongs to whatever was used before.
        await expect(this.page.getByTestId('prompt')).toHaveText(new RegExp(this.t('prompt.door.open')), { timeout: 2000 * SLOW });
        await this.interact();
      }
      await this.page.waitForFunction((id) => (window as any).__game.stage.door(id).motion.state === 'open', door, { timeout: 2000 * SLOW });
    }).toPass({ timeout: 20_000 * SLOW });
  }

  private async walk<A>(forward: boolean, until: (arg: A) => boolean, arg: A): Promise<void> {
    // Whoever is made to look elsewhere on the way turns back and walks on.
    const watch = await this.page.evaluateHandle((yaw) => { const s = (window as any).__game.stage; return setInterval(() => { if (!s.gripped) s.player.yaw = yaw; }, 30); }, forward ? 0 : Math.PI);
    await this.page.keyboard.down('KeyW');
    try {
      await this.page.waitForFunction(until as never, arg as never, { timeout: 15_000 * SLOW, polling: 30 });
    } finally {
      await this.page.keyboard.up('KeyW');
      await this.page.evaluate((id) => clearInterval(id), watch);
    }
  }

  async stepper(label: MessageKey, value: number, press: 'up' | 'down' = 'down'): Promise<void> {
    const dial = this.page.getByRole('spinbutton', { name: this.t(label), exact: true });
    await dial.focus();
    for (let i = 0; i < 80 && Number(await dial.getAttribute('aria-valuenow')) !== value; i++) await this.page.keyboard.press(press === 'up' ? 'ArrowUp' : 'ArrowDown');
    await expect(dial).toHaveAttribute('aria-valuenow', String(value));
  }

  // ------------------------------------------------------------ the chapters
  async prologue(): Promise<this> {
    await this.use('a.phone');
    await this.talk('a.oldwoman', 'oldwoman.sister', 'oldwoman.kind');
    await this.use('a.map', 'a.fare', 'a.oldticket');
    await this.look('a.machine');
    await this.interact();
    await this.page.getByText(this.t('station.kurotsuki'), { exact: true }).click();
    await this.stepper('puzzle.ticket.year', 61);
    await this.stepper('puzzle.ticket.month', 12, 'up');
    await this.stepper('puzzle.ticket.day', 23, 'up');
    await this.page.getByText(this.t('puzzle.ticket.oneway'), { exact: true }).click();
    await this.button('puzzle.ticket.print').click();
    await this.phase('playing');
    expect(await this.has('ticketBought')).toBe(true);
    return this.through('passengerA.rear', 'passengerB');
  }

  async noShadows(): Promise<this> {
    // He comes by himself to look at the ticket.
    await this.standAt('passengerB', 0, -1);
    await this.phase('modal', 40_000);
    await this.answer('conductor.askYui');
    await this.talk('b.child', 'child.lady');
    await this.use('b.newspaper', 'b.fuse', 'b.breaker');
    expect(await this.has('power')).toBe(true);
    return this.through('passengerB.rear', 'dining');
  }

  async dining(): Promise<this> {
    await this.talk('d.waiter', 'waiter.refuse');
    await this.use('d.slip');
    await this.look('d.clock');
    await this.interact();
    await this.stepper('puzzle.clock.hour', 11);
    await this.stepper('puzzle.clock.minute', 47);
    await this.button('puzzle.clock.set').click();
    await this.phase('playing');
    await this.use('d.drawer');
    expect(await this.has('storageKeyTaken')).toBe(true);
    return this.through('dining.rear', 'storage');
  }

  async storage(): Promise<this> {
    await this.use('s.ledger', 's.tag', 's.letter', 's.comb', 's.watch', 's.camera', 's.duck', 's.alarm', 's.gloves', 's.ledger');
    expect(await this.has('lostReturned')).toBe(true);
    return this.through('storage.rear', 'medical');
  }

  async medical(): Promise<this> {
    await this.use('m.log', 'm.lullaby');
    await this.talk('m.intercom', 'nurse.truth');
    await this.talk('m.woman', 'woman.give');
    await this.look('m.musicbox');
    await this.interact();
    await this.phase('modal');
    for (const bell of LULLABY) await this.page.keyboard.press(`Digit${bell}`);
    await this.phase('playing');
    expect(await this.has('bellsRung')).toBe(true);
    return this.through('medical.rear', 'lastCar');
  }

  async lastCar(): Promise<this> {
    await this.use('l.diary', 'l.manifest');
    await this.talk('l.yui', 'yui.promise');
    await this.use('l.hook');
    expect(await this.has('crewKeyTaken')).toBe(true);
    await this.through('lastCar.front', 'medical');
    await this.through('medical.front', 'storage');
    await this.through('storage.front', 'dining');
    await this.through('dining.front', 'passengerB');
    return this;
  }

  async cab(reply: ReplyId, ending: EndingId): Promise<this> {
    await this.use('f.portrait', 'f.orders');
    await this.through('firstClass.front', 'cab');
    await this.talk('c.conductor', reply);
    await this.phase('over');
    await expect(this.page.getByRole('heading', { name: this.t(`ending.${ending}`) })).toBeVisible();
    return this;
  }

  healthy(): void {
    expect(this.errors).toEqual([]);
  }
}
