import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ACHIEVEMENT_IDS } from '../../web/src/engine/story/ids';
import { createState } from '../../web/src/engine/story/state';
import { SaveStore } from '../../web/src/save/SaveStore';
import { ApiClient, SyncService, type Session } from '../../web/src/save/sync';
import { PrismaService } from '../src/common/PrismaService';
import { readConfig } from '../src/config';
import { createServer } from '../src/server';

const SECRET = 'a-secret-that-is-only-used-in-tests-0123456789';
let app: NestExpressApplication;
let base = '';
let players = 0;

beforeAll(async () => {
  app = await createServer(readConfig({ ...process.env, JWT_SECRET: SECRET, WEB_ORIGINS: 'http://game.test', PORT: '0', TRUST_PROXY: '1' }), true);
  await app.listen(0);
  base = (await app.getUrl()).replace('[::1]', 'localhost');
});
afterAll(() => app?.close());

/** Every caller comes from an address of its own, so that one test cannot use up the limit of another. */
async function call(method: string, path: string, { token, body, ip = '10.0.0.1' }: { token?: string; body?: unknown; ip?: string } = {}) {
  const response = await fetch(`${base}/${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: (text ? JSON.parse(text) : null) as any };
}
async function join() {
  const n = ++players;
  const account = { email: `player${n}@example.com`, password: 'correct horse battery' };
  const ip = `10.1.0.${n}`;
  const { status, body } = await call('POST', 'auth/register', { body: account, ip });
  expect(status).toBe(201);
  return { ...account, ip, token: body.accessToken as string, refreshToken: body.refreshToken as string };
}
const save = (savedAt: number, over: object = {}) => ({ version: 1, savedAt, state: { ...createState(), inventory: ['ticket', null, 'comb', null, null, null], choices: { oldwoman: 'kind' }, ...over } });
const nothing = { chapters: [], documents: [], endings: [], achievements: [] };

describe('accounts', () => {
  it('registers, signs in and tells who is there', async () => {
    const me = await join();
    const login = await call('POST', 'auth/login', { body: { email: ` ${me.email.toUpperCase()} `, password: me.password }, ip: me.ip });
    expect(login.status).toBe(200);
    const who = await call('GET', 'players/me', { token: login.body.accessToken, ip: me.ip });
    expect(who.body).toMatchObject({ email: me.email });
    expect(JSON.stringify(who.body)).not.toMatch(/password|hash/i);
  });

  it('never stores what it could leak', async () => {
    const me = await join();
    const db = app.get(PrismaService);
    const user = await db.user.findUniqueOrThrow({ where: { email: me.email }, include: { sessions: true } });
    expect(JSON.stringify(user)).not.toContain(me.password);
    expect(JSON.stringify(user)).not.toContain(me.refreshToken);
  });

  it('refuses a taken address, a wrong password and an unknown player', async () => {
    const me = await join();
    expect((await call('POST', 'auth/register', { body: me, ip: me.ip })).status).toBe(409);
    const wrong = await call('POST', 'auth/login', { body: { email: me.email, password: 'wrong' }, ip: me.ip });
    const unknown = await call('POST', 'auth/login', { body: { email: 'nobody@example.com', password: 'wrong' }, ip: me.ip });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  it.each([{}, { email: 'nope', password: 'long enough 123' }, { email: 'a@example.com', password: 'short' }, { email: ['a@example.com'], password: 'long enough 123' }])('refuses to register %j', async (body) => {
    expect((await call('POST', 'auth/register', { body, ip: '10.2.0.1' })).status).toBe(400);
  });

  it('renews a session once and ends it when an old token is used again later', async () => {
    const me = await join();
    const next = await call('POST', 'auth/refresh', { body: { refreshToken: me.refreshToken }, ip: me.ip });
    expect(next.status).toBe(200);
    // A minute passes.
    const db = app.get(PrismaService);
    const { id, expiresAt } = await db.session.findFirstOrThrow({ where: { user: { email: me.email } } });
    await db.session.update({ where: { id }, data: { expiresAt: new Date(expiresAt.getTime() - 60_000) } });
    expect((await call('POST', 'auth/refresh', { body: { refreshToken: me.refreshToken }, ip: me.ip })).status).toBe(401);
    expect((await call('POST', 'auth/refresh', { body: { refreshToken: next.body.refreshToken }, ip: me.ip })).status).toBe(401);
  });

  it('lets only one of two simultaneous renewals through', async () => {
    const me = await join();
    const both = await Promise.all([1, 2].map(() => call('POST', 'auth/refresh', { body: { refreshToken: me.refreshToken }, ip: me.ip })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
    // The one that came through can go on.
    const { refreshToken } = both.find((r) => r.status === 200)!.body;
    expect((await call('POST', 'auth/refresh', { body: { refreshToken }, ip: me.ip })).status).toBe(200);
  });

  it('cannot be renewed after signing out', async () => {
    const me = await join();
    expect((await call('POST', 'auth/logout', { body: { refreshToken: me.refreshToken }, ip: me.ip })).status).toBe(204);
    expect((await call('POST', 'auth/refresh', { body: { refreshToken: me.refreshToken }, ip: me.ip })).status).toBe(401);
  });

  it('refuses missing, forged, unsigned and expired access tokens', async () => {
    const me = await join();
    const id = (await call('GET', 'players/me', { token: me.token, ip: me.ip })).body.id as string;
    const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id })).toString('base64url')}.`;
    const forged = new JwtService({ secret: 'another-secret-another-secret-another' }).sign({ sub: id });
    const expired = new JwtService({ secret: SECRET }).sign({ sub: id }, { expiresIn: -5 });
    for (const token of [undefined, 'x', unsigned, forged, expired]) {
      for (const [method, path] of [['GET', 'players/me'], ['GET', 'saves'], ['POST', 'sync'], ['GET', 'achievements/mine']] as const) {
        expect((await call(method, path, { token, ip: me.ip, ...(method === 'POST' ? { body: {} } : {}) })).status).toBe(401);
      }
    }
  });

  it('deletes everything with the account, but only with the password', async () => {
    const me = await join();
    await call('POST', 'sync', { token: me.token, ip: me.ip, body: { saves: { 1: save(5) }, progress: { ...nothing, endings: ['bad'] } } });
    expect((await call('DELETE', 'players/me', { token: me.token, ip: me.ip, body: { password: 'wrong' } })).status).toBe(401);
    expect((await call('DELETE', 'players/me', { token: me.token, ip: me.ip, body: { password: me.password } })).status).toBe(204);
    expect((await call('POST', 'auth/login', { body: me, ip: me.ip })).status).toBe(401);
    // Its access token outlives it for some minutes, but opens nothing.
    expect((await call('POST', 'sync', { token: me.token, ip: me.ip, body: { saves: { 1: save(5) }, progress: nothing } })).status).toBe(401);
    expect(await app.get(PrismaService).gameSave.count({ where: { user: { email: me.email } } })).toBe(0);
  });

  it('slows down whoever keeps guessing', async () => {
    const answers = [];
    for (let i = 0; i < 12; i++) answers.push((await call('POST', 'auth/login', { body: { email: 'victim@example.com', password: `guess${i}` }, ip: '10.9.9.9' })).status);
    expect(answers.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(answers.slice(10)).toEqual([429, 429]);
  });
});

describe('profile', () => {
  it('keeps a name and a language', async () => {
    const me = await join();
    expect((await call('GET', 'profiles/me', { token: me.token, ip: me.ip })).body).toEqual({ displayName: null, locale: 'en' });
    await call('PATCH', 'profiles/me', { token: me.token, ip: me.ip, body: { displayName: ' เร็น ', locale: 'th', userId: 'somebody else' } });
    expect((await call('GET', 'profiles/me', { token: me.token, ip: me.ip })).body).toEqual({ displayName: 'เร็น', locale: 'th' });
    expect((await call('PATCH', 'profiles/me', { token: me.token, ip: me.ip, body: { locale: 'xx' } })).status).toBe(400);
  });
});

describe('sync', () => {
  it('knows every achievement of the game', async () => {
    const { body } = await call('GET', 'achievements');
    expect((body as { id: string }[]).map((a) => a.id)).toEqual([...ACHIEVEMENT_IDS]);
  });

  it('keeps the newest of each slot and adds up progress', async () => {
    const me = await join();
    const sync = (saves: object, progress: object) => call('POST', 'sync', { token: me.token, ip: me.ip, body: { saves, progress: { ...nothing, ...progress } } });
    await sync({ 1: save(100, { playSeconds: 1 }), 2: save(100) }, { documents: ['note'], achievements: ['comb', 'from_the_future'] });
    const { body } = await sync({ 1: save(50, { playSeconds: 2 }), 2: { deletedAt: 101 }, auto: save(7) }, { documents: ['fare', 'note'], endings: ['true'] });
    expect(body.saves['1']).toEqual(save(100, { playSeconds: 1 }));
    expect(body.saves['2']).toEqual({ deletedAt: 101 });
    expect(body.saves.auto.savedAt).toBe(7);
    expect(body.progress).toEqual({ chapters: [], documents: ['note', 'fare'], endings: ['true'], achievements: ['comb'] });
  });

  it('unpacks what is carried and what was decided, and forgets it with the save', async () => {
    const me = await join();
    await call('PUT', 'saves/1', { token: me.token, ip: me.ip, body: save(10) });
    expect((await call('GET', 'inventory', { token: me.token, ip: me.ip })).body).toEqual([{ slot: '1', position: 0, item: 'ticket' }, { slot: '1', position: 2, item: 'comb' }]);
    expect((await call('GET', 'choices', { token: me.token, ip: me.ip })).body).toEqual([{ slot: '1', choice: 'oldwoman', value: 'kind' }]);
    expect((await call('GET', 'saves/1', { token: me.token, ip: me.ip })).body).toEqual(save(10));
    await call('PUT', 'saves/1', { token: me.token, ip: me.ip, body: { deletedAt: 11 } });
    expect((await call('GET', 'inventory', { token: me.token, ip: me.ip })).body).toEqual([]);
    expect((await call('GET', 'saves/1', { token: me.token, ip: me.ip })).status).toBe(404);
    expect((await call('GET', 'saves/9', { token: me.token, ip: me.ip })).status).toBe(400);
  });

  it('shows nobody the saves of others', async () => {
    const [mine, other] = [await join(), await join()];
    await call('PUT', 'saves/1', { token: mine.token, ip: mine.ip, body: save(10) });
    expect((await call('GET', 'saves', { token: other.token, ip: other.ip })).body).toEqual({});
  });

  it('does not let a clock that is years ahead win for ever', async () => {
    const me = await join();
    const { body } = await call('PUT', 'saves/1', { token: me.token, ip: me.ip, body: save(Date.now() + 1e12) });
    expect(body.savedAt).toBeLessThan(Date.now() + 25 * 3600 * 1000);
  });

  it('survives many devices at once', async () => {
    const me = await join();
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => call('POST', 'sync', { token: me.token, ip: me.ip, body: { saves: { 1: save(100 + i, { playSeconds: i }) }, progress: { ...nothing, chapters: [`ch${i}`] } } })));
    expect(answers.map((a) => a.status)).toEqual(Array(12).fill(200));
    const { body } = await call('POST', 'sync', { token: me.token, ip: me.ip, body: { saves: {}, progress: nothing } });
    expect(body.saves['1'].state.playSeconds).toBe(11);
    expect(body.progress.chapters).toHaveLength(12);
  });

  it.each([
    ['a missing part', { saves: {} }],
    ['an unknown slot', { saves: { 7: save(1) }, progress: nothing }],
    ['a broken state', { saves: { 1: { version: 1, savedAt: 1, state: { chapter: 4 } } }, progress: nothing }],
    ['names that are not names', { saves: {}, progress: { ...nothing, endings: ["'; DROP TABLE users; --"] } }],
    ['endless lists', { saves: {}, progress: { ...nothing, documents: Array(5000).fill('x') } }],
  ])('refuses %s', async (_, body) => {
    const me = await join();
    expect((await call('POST', 'sync', { token: me.token, ip: me.ip, body })).status).toBe(400);
  });

  it('refuses a body that is far too large', async () => {
    const me = await join();
    expect((await call('POST', 'sync', { token: me.token, ip: me.ip, body: { junk: 'x'.repeat(400_000) } })).status).toBe(413);
  });
});

describe('the game itself, against the real server', () => {
  class Shelf { private readonly data = new Map<string, string>(); getItem(k: string) { return this.data.get(k) ?? null; } setItem(k: string, v: string) { this.data.set(k, v); } }
  const device = (now: () => number) => {
    const store = new SaveStore(new Shelf(), now);
    let session: Session | null = null;
    const api = new ApiClient(base, null, (s) => (session = s), (url, init) => fetch(url, { ...init, headers: { ...(init?.headers as object), 'x-forwarded-for': '10.7.0.1' } }));
    const seen: string[] = [];
    return { store, api, seen, session: () => session, sync: new SyncService(store, api, (s) => seen.push(s), () => undefined) };
  };

  it('carries a game from the phone to the desktop, and a deletion back', async () => {
    let now = Date.now();
    const [phone, desktop] = [device(() => now), device(() => now)];
    await phone.api.register('both@example.com', 'correct horse battery');
    phone.store.save('1', { ...createState(), playSeconds: 321 });
    phone.store.collect({ endings: ['bad'] });
    await phone.sync.sync();

    await desktop.api.login('both@example.com', 'correct horse battery');
    await desktop.sync.sync();
    expect(desktop.store.get('1')?.state).toEqual({ ...createState(), playSeconds: 321 });
    expect(desktop.store.profile.endings).toEqual(['bad']);

    now += 1000;
    desktop.store.remove('1');
    await desktop.sync.sync();
    await phone.sync.sync();
    expect(phone.store.get('1')).toBeNull();
    expect(phone.seen).toEqual(['syncing', 'idle', 'syncing', 'idle']);
  });

  it('goes on after the access token has expired', async () => {
    const one = device(Date.now);
    await one.api.register('late@example.com', 'correct horse battery');
    const old = one.session()!.refreshToken;
    one.api.session = { ...one.api.session!, accessToken: 'expired' };
    await one.sync.sync();
    expect(one.seen).toEqual(['syncing', 'idle']);
    expect(one.session()!.refreshToken).not.toBe(old);
  });
});

describe('the server', () => {
  it('is healthy', async () => expect((await call('GET', 'health')).body).toEqual({ status: 'ok' }));

  it('talks only to the game’s own pages', async () => {
    const ask = (origin: string) => fetch(`${base}/sync`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
    expect((await ask('http://game.test')).headers.get('access-control-allow-origin')).toBe('http://game.test');
    expect((await ask('http://evil.test')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('will not start half configured', () => {
    expect(() => readConfig({})).toThrow(/DATABASE_URL[\s\S]*JWT_SECRET/);
    expect(() => readConfig({ DATABASE_URL: 'x', JWT_SECRET: 'short' })).toThrow(/32/);
  });
});
