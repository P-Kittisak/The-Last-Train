import EmbeddedPostgres from 'embedded-postgres';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';

// embedded-postgres ends the process with 0 when it has nothing left to do, which would hide failed tests.
process.prependListener('beforeExit', () => {
  if (process.exitCode) process.exit(process.exitCode);
});

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

/** Starts a real PostgreSQL for the tests, or uses the one in TEST_DATABASE_URL, and runs the migrations on it. */
export default async function setup(): Promise<() => Promise<void>> {
  let url = process.env.TEST_DATABASE_URL;
  let stop = async (): Promise<void> => undefined;
  if (!url) {
    const databaseDir = mkdtempSync(path.join(tmpdir(), 'last-train-pg-'));
    const port = await freePort();
    const pg = new EmbeddedPostgres({ databaseDir, port, user: 'test', password: 'test', persistent: false, onLog: () => undefined, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'fsync=off'] });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('train');
    url = `postgresql://test:test@localhost:${port}/train`;
    stop = async () => {
      await pg.stop();
      await rm(databaseDir, { recursive: true, force: true, maxRetries: 5 });
    };
  }
  process.env.DATABASE_URL = url;
  try {
    execFileSync(process.execPath, [createRequire(__filename).resolve('prisma/build/index.js'), 'migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  } catch (error) {
    await stop();
    throw error;
  }
  return stop;
}
