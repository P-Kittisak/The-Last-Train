import { parseProfile, parseSlots } from './schema';
import type { SaveStore } from './SaveStore';
import type { Profile, Slots } from './types';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';
export type AccountError = 'credentials' | 'taken' | 'invalid' | 'offline' | 'busy';

export interface Session {
  email: string;
  accessToken: string;
  refreshToken: string;
}

export interface SyncBody {
  saves: Slots;
  progress: Profile;
}

export class ApiError extends Error {
  /** 0 when the server could not be reached. */
  constructor(readonly status: number) {
    super(status === 0 ? 'The server cannot be reached' : `The server answered ${status}`);
  }

  get reason(): AccountError {
    if (this.status === 401) return 'credentials';
    if (this.status === 409) return 'taken';
    if (this.status === 429) return 'busy';
    return this.status >= 400 && this.status < 500 ? 'invalid' : 'offline';
  }
}

/** Other tabs of the same browser, which use the same session. */
export interface Tabs {
  latest(): Session | null;
  /** Runs the work while no other tab does the same. */
  alone<T>(work: () => Promise<T>): Promise<T>;
}
const NO_TABS: Tabs = { latest: () => null, alone: (work) => work() };

const TIMEOUT_MS = 12_000;

/** Talks to the game server. Renews the short-lived access token by itself. */
export class ApiClient {
  private renewing: Promise<void> | null = null;

  constructor(
    private readonly base: string,
    public session: Session | null,
    private readonly onSession: (session: Session | null) => void,
    private readonly http: typeof fetch = (...args) => fetch(...args),
    private readonly tabs: Tabs = NO_TABS,
  ) {}

  register(email: string, password: string): Promise<void> {
    return this.open('auth/register', email, password);
  }

  login(email: string, password: string): Promise<void> {
    return this.open('auth/login', email, password);
  }

  async logout(): Promise<void> {
    const { session } = this;
    this.keep(null);
    if (session) await this.send('auth/logout', 'POST', { refreshToken: session.refreshToken }).catch(() => undefined);
  }

  /** Deletes the account on the server. The password is asked again, because this cannot be undone. */
  async deleteAccount(password: string): Promise<void> {
    await this.authorised('players/me', 'DELETE', { password });
    this.keep(null);
  }

  async sync(body: SyncBody): Promise<SyncBody> {
    const answer = (await this.authorised('sync', 'POST', body)) as { saves?: unknown; progress?: unknown };
    return { saves: parseSlots(answer.saves), progress: parseProfile(answer.progress) };
  }

  private async open(path: string, email: string, password: string): Promise<void> {
    const tokens = (await this.send(path, 'POST', { email, password })) as Omit<Session, 'email'>;
    this.keep({ email, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
  }

  private async authorised(path: string, method: string, body: unknown): Promise<unknown> {
    try {
      return await this.send(path, method, body, this.session?.accessToken);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401 || !this.session) throw error;
      await this.renew();
      return this.send(path, method, body, this.session?.accessToken);
    }
  }

  /** Refresh tokens work once, so two requests must share one renewal. */
  private renew(): Promise<void> {
    this.renewing ??= this.tabs.alone(async () => {
      const session = this.session!;
      const latest = this.tabs.latest();
      if (latest && latest.refreshToken !== session.refreshToken) return this.keep(latest);
      try {
        const tokens = (await this.send('auth/refresh', 'POST', { refreshToken: session.refreshToken })) as Omit<Session, 'email'>;
        this.keep({ email: session.email, accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) this.keep(null);
        throw error;
      }
    }).finally(() => {
      this.renewing = null;
    });
    return this.renewing;
  }

  private keep(session: Session | null): void {
    this.session = session;
    this.onSession(session);
  }

  private async send(path: string, method: string, body: unknown, token?: string): Promise<unknown> {
    let response: Response;
    try {
      response = await this.http(`${this.base.replace(/\/$/, '')}/${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ApiError(0);
    }
    if (!response.ok) throw new ApiError(response.status);
    return response.status === 204 ? null : response.json();
  }
}

/** Keeps this device and the account the same. Local data is always written first. */
export class SyncService {
  private running = false;
  private again = false;

  constructor(
    private readonly store: SaveStore,
    private readonly api: ApiClient,
    private readonly onStatus: (status: SyncStatus) => void,
    private readonly onMerged: () => void,
  ) {}

  async sync(): Promise<void> {
    if (!this.api.session) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.onStatus('syncing');
    try {
      do {
        this.again = false;
        const merged = await this.api.sync({ saves: this.store.slots, progress: this.store.profile });
        this.store.merge(merged.saves, merged.progress);
        this.onMerged();
      } while (this.again);
      this.onStatus('idle');
    } catch (error) {
      const unreachable = !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
      this.onStatus(unreachable ? 'offline' : 'error');
    } finally {
      this.running = false;
    }
  }
}
