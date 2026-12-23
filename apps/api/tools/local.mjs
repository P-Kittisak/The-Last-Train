// Runs the API with a PostgreSQL of its own, without Docker. For development and browser tests.
// Usage: node tools/local.mjs [--temp]   (--temp forgets everything afterwards)
// Environment: PORT (3000), WEB_ORIGINS (http://localhost:5189), DB_PORT (54329)
import EmbeddedPostgres from 'embedded-postgres';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const home = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = process.argv.includes('--temp');
const PREFIX = 'last-train-api-';
// Windows stops a program without letting it tidy up, so earlier runs may have left theirs.
if (temp) for (const name of readdirSync(tmpdir())) {
  const old = path.join(tmpdir(), name);
  if (name.startsWith(PREFIX) && Date.now() - statSync(old).mtimeMs > 3_600_000) rmSync(old, { recursive: true, force: true });
}
const folder = temp ? mkdtempSync(path.join(tmpdir(), PREFIX)) : path.join(home, '.data');
mkdirSync(folder, { recursive: true });
const secretFile = path.join(folder, 'secret');
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(48).toString('base64url'));

const port = Number(process.env.DB_PORT ?? 54329);
const databaseDir = path.join(folder, 'postgres');
const fresh = !existsSync(path.join(databaseDir, 'PG_VERSION'));
const pg = new EmbeddedPostgres({ databaseDir, port, user: 'train', password: 'train', persistent: true, onLog: () => undefined, initdbFlags: ['--encoding=UTF8', '--locale=C'] });
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase('train');

const env = { PORT: '3000', WEB_ORIGINS: 'http://localhost:5189', ...process.env, DATABASE_URL: `postgresql://train:train@localhost:${port}/train`, JWT_SECRET: readFileSync(secretFile, 'utf8') };
execFileSync(process.execPath, [createRequire(import.meta.url).resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: home, env, stdio: 'inherit' });
const api = spawn(process.execPath, ['--enable-source-maps', 'dist/main.js'], { cwd: home, env, stdio: 'inherit' });

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  api.kill();
  await pg.stop();
  if (temp) rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop);
api.on('exit', stop);
