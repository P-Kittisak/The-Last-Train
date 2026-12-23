// Writes .env with fresh secrets for docker compose. Never replaces one that exists.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const secret = () => randomBytes(48).toString('base64url');
const text = readFileSync(new URL('.env.example', root), 'utf8').replace(/^(POSTGRES_PASSWORD|JWT_SECRET)=$/gm, (_, name) => `${name}=${secret()}`);
try {
  writeFileSync(new URL('.env', root), text, { flag: 'wx', mode: 0o600 });
  console.log('Wrote .env');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env already exists, left as it is');
}
