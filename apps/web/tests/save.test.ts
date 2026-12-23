import { describe, expect, it, vi } from 'vitest';
import { createState } from '../src/engine/story/state';
import { SaveStore, type Shelf } from '../src/save/SaveStore';
import { parseProfile, parseSave, parseSlots, parseState } from '../src/save/schema';
import { ApiClient, ApiError, SyncService, type Session, type SyncStatus } from '../src/save/sync';
import { isSave, SAVE_VERSION } from '../src/save/types';

class MemoryShelf implements Shelf {
  readonly data = new Map<string, string>();
  full = false;
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  setItem(key: string, value: string): void {
    if (this.full) throw new Error('QuotaExceeded');
    this.data.set(key, value);
  }
}
const stateAt = (playSeconds: number) => ({ ...createState(), playSeconds });

describe('save schema', () => {
  it('reads back exactly what was written', () => {
    const state = stateAt(12);
    expect(parseState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('repairs broken fields and drops what it does not know', () => {
    const broken = { ...stateAt(5), sanity: 900, omamori: 'many', inventory: ['no such thing', 7], documents: ['note', 'note', 'nonsense'], flags: { made_up: true }, choices: [], extra: 1 };
    const state = parseState(broken)!;
    expect(state).toMatchObject({ sanity: 100, omamori: 0, documents: ['note'], flags: {}, choices: {} });
    expect(state.inventory).toEqual([null, null, null, null, null, null]);
    expect(state).not.toHaveProperty('extra');
  });

  it('keeps the player inside the carriage', () => {
    const state = parseState({ ...createState(), place: { car: 'dining', x: 80, z: -500, yaw: Number.NaN } })!;
    expect(state.place).toEqual({ car: 'dining', x: 1.4, z: -9.6, yaw: 0 });
  });

  it.each([null, 3, 'x', [], {}, { chapter: 'ch9', place: { car: 'dining' } }, { chapter: 'ch1' }])('refuses %j', (value) => expect(parseState(value)).toBeNull());

  it('walks a save through every version in between', () => {
    const old = { version: 1, savedAt: 5, state: { ...createState(), fear: 30 } };
    const migrations = { 1: ({ fear, ...s }: Record<string, unknown>) => ({ ...s, dread: fear }), 2: ({ dread, ...s }: Record<string, unknown>) => ({ ...s, sanity: 100 - Number(dread) }) };
    expect(parseSave(old, migrations, 3)?.state.sanity).toBe(70);
    expect(parseSave(old, { 1: migrations[1] }, 3)).toBeNull();
  });

  it('leaves saves from a newer game alone', () => expect(parseSave({ version: SAVE_VERSION + 1, savedAt: 5, state: createState() })).toBeNull());
  it('always has the first chapter open', () => expect(parseProfile({ chapters: ['ch2'], endings: 'all' })).toEqual({ chapters: ['prologue', 'ch2'], documents: [], endings: [], achievements: [] }));
  it('ignores unknown slots', () => expect(parseSlots({ 9: { deletedAt: 4 }, 1: { deletedAt: 4 } })).toEqual({ 1: { deletedAt: 4 } }));
});

describe('SaveStore', () => {
  it('survives a reload', () => {
    const shelf = new MemoryShelf();
    new SaveStore(shelf, () => 100).save('1', stateAt(42));
    expect(new SaveStore(shelf).get('1')?.state.playSeconds).toBe(42);
  });

  it('keeps no link to the running game', () => {
    const store = new SaveStore(new MemoryShelf());
    const state = stateAt(1);
    store.save('auto', state);
    state.playSeconds = 99;
    expect(store.get('auto')?.state.playSeconds).toBe(1);
  });

  it('starts empty from damaged storage', () => {
    const shelf = new MemoryShelf();
    shelf.data.set('last-train.saves', '{"1": {"vers');
    expect(new SaveStore(shelf).newest()).toBeNull();
  });

  it('plays on when the browser keeps nothing', () => {
    const shelf = new MemoryShelf();
    shelf.full = true;
    const store = new SaveStore(shelf);
    store.save('1', stateAt(3));
    expect(store.get('1')?.state.playSeconds).toBe(3);
    expect(store.durable).toBe(false);
    expect(() => new SaveStore(null).save('1', stateAt(3))).not.toThrow();
  });

  it('continues the newest save, whichever slot holds it', () => {
    let now = 10;
    const store = new SaveStore(new MemoryShelf(), () => now++);
    store.save('2', stateAt(1));
    store.save('auto', stateAt(2));
    store.save('3', stateAt(3));
    expect(store.newest()?.state.playSeconds).toBe(3);
    store.remove('3');
    expect(store.newest()?.state.playSeconds).toBe(2);
  });

  it('never resumes somebody already mad with fear', () => {
    const store = new SaveStore(new MemoryShelf());
    store.save('1', { ...createState(), sanity: 2 });
    expect(SaveStore.resume(store.get('1')!).sanity).toBe(45);
    expect(store.get('1')!.state.sanity).toBe(2);
  });

  it('takes the newer slot from another device, deletions included', () => {
    let now = 100;
    const [phone, desktop] = [new SaveStore(new MemoryShelf(), () => now), new SaveStore(new MemoryShelf(), () => now)];
    phone.save('1', stateAt(1));
    desktop.merge(phone.slots, phone.profile);
    now = 200;
    desktop.save('1', stateAt(2));
    phone.merge(desktop.slots, desktop.profile);
    expect(phone.get('1')?.state.playSeconds).toBe(2);
    phone.remove('1');
    desktop.merge(phone.slots, phone.profile);
    expect(desktop.get('1')).toBeNull();
    expect(isSave(desktop.slots['1'])).toBe(false);
  });

  it('saves later than before even when the clock runs backwards', () => {
    let now = 500;
    const store = new SaveStore(new MemoryShelf(), () => now);
    store.save('1', stateAt(1));
    now = 3;
    store.save('1', stateAt(2));
    expect(store.get('1')!.savedAt).toBe(501);
  });

  it('adds progress up and says when something is new', () => {
    const store = new SaveStore(new MemoryShelf());
    expect(store.collect({ documents: ['note'] })).toBe(true);
    expect(store.collect({ documents: ['note'] })).toBe(false);
    expect(store.profile.documents).toEqual(['note']);
  });
});

type Reply = [status: number, body?: unknown];
function server(...replies: Reply[]) {
  const calls: { path: string; token: string | null; body: unknown }[] = [];
  const http = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ path: String(url).replace('http://api/', ''), token: new Headers(init?.headers).get('authorization'), body: JSON.parse(String(init?.body)) });
    const [status, body] = replies.shift() ?? [500];
    if (status === 0) throw new TypeError('Failed to fetch');
    return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
  });
  return { calls, http: http as unknown as typeof fetch };
}
const session: Session = { email: 'a@b.c', accessToken: 'old', refreshToken: 'r1' };

describe('ApiClient', () => {
  it('signs in and remembers the session', async () => {
    const { http, calls } = server([200, { accessToken: 'A', refreshToken: 'R' }]);
    const kept = vi.fn();
    await new ApiClient('http://api/', null, kept, http).login('a@b.c', 'secret');
    expect(calls[0]).toMatchObject({ path: 'auth/login', body: { email: 'a@b.c', password: 'secret' } });
    expect(kept).toHaveBeenCalledWith({ email: 'a@b.c', accessToken: 'A', refreshToken: 'R' });
  });

  it.each([[401, 'credentials'], [409, 'taken'], [429, 'busy'], [400, 'invalid'], [503, 'offline'], [0, 'offline']] as const)('explains status %i as %s', async (status, reason) => {
    const failed = await new ApiClient('http://api', null, vi.fn(), server([status]).http).login('a', 'b').catch((e: unknown) => e);
    expect(failed).toBeInstanceOf(ApiError);
    expect((failed as ApiError).reason).toBe(reason);
  });

  it('renews an expired token once, even for two requests', async () => {
    const { http, calls } = server([401], [401], [200, { accessToken: 'new', refreshToken: 'r2' }], [200], [200]);
    const api = new ApiClient('http://api', session, vi.fn(), http);
    const body = { saves: {}, progress: parseProfile(null) };
    await Promise.all([api.sync(body), api.sync(body)]);
    expect(calls.map((c) => c.path)).toEqual(['sync', 'sync', 'auth/refresh', 'sync', 'sync']);
    expect(calls.at(-1)!.token).toBe('Bearer new');
    expect(api.session?.refreshToken).toBe('r2');
  });

  it('takes over the session that another tab has just renewed', async () => {
    const { http, calls } = server([401], [401], [200, { accessToken: 'new', refreshToken: 'r2' }], [200], [200]);
    let stored: Session | null = session;
    let queue: Promise<unknown> = Promise.resolve();
    const tabs = { latest: () => stored, alone: <T>(work: () => Promise<T>): Promise<T> => { const mine = queue.then(work); queue = mine; return mine; } };
    const [one, two] = [1, 2].map(() => new ApiClient('http://api', session, (s) => (stored = s), http, tabs));
    const body = { saves: {}, progress: parseProfile(null) };
    await Promise.all([one!.sync(body), two!.sync(body)]);
    expect(calls.filter((c) => c.path === 'auth/refresh')).toHaveLength(1);
    expect([one!.session?.accessToken, two!.session?.accessToken]).toEqual(['new', 'new']);
  });

  it('signs out when the session cannot be renewed', async () => {
    const api = new ApiClient('http://api', session, vi.fn(), server([401], [401]).http);
    await expect(api.sync({ saves: {}, progress: parseProfile(null) })).rejects.toThrow();
    expect(api.session).toBeNull();
  });

  it('stays signed in when the network fails during renewal', async () => {
    const api = new ApiClient('http://api', session, vi.fn(), server([401], [0]).http);
    await expect(api.sync({ saves: {}, progress: parseProfile(null) })).rejects.toThrow();
    expect(api.session).toEqual(session);
  });
});

describe('SyncService', () => {
  const setup = (...replies: Reply[]) => {
    const { http, calls } = server(...replies);
    const store = new SaveStore(new MemoryShelf(), () => 50);
    const seen: SyncStatus[] = [];
    return { calls, store, seen, sync: new SyncService(store, new ApiClient('http://api', session, vi.fn(), http), (s) => seen.push(s), () => undefined) };
  };

  it('brings in what other devices saved', async () => {
    const { store, sync, seen } = setup([200, { saves: { 2: { version: 1, savedAt: 9, state: stateAt(77) } }, progress: { endings: ['true'] } }]);
    await sync.sync();
    expect(store.get('2')?.state.playSeconds).toBe(77);
    expect(store.profile.endings).toEqual(['true']);
    expect(seen).toEqual(['syncing', 'idle']);
  });

  it('keeps local saves when offline', async () => {
    const { store, sync, seen } = setup([0]);
    store.save('1', stateAt(8));
    await sync.sync();
    expect(store.get('1')?.state.playSeconds).toBe(8);
    expect(seen).toEqual(['syncing', 'offline']);
  });

  it('runs once more for a save made while it was busy', async () => {
    const { store, sync, calls } = setup([200], [200]);
    const first = sync.sync();
    store.save('1', stateAt(8));
    await Promise.all([first, sync.sync()]);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body).toMatchObject({ saves: { 1: { state: { playSeconds: 8 } } } });
  });
});
