import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';
import type { GameState } from '../../engine/story/state';
import { SaveStore, type Shelf } from '../../save/SaveStore';
import type { Profile, SaveRecord, SlotId, Slots } from '../../save/types';
import { ApiClient, ApiError, SyncService, type AccountError, type Session, type SyncStatus } from '../../save/sync';

const SESSION_KEY = 'last-train.session';
const API_URL: string | undefined = import.meta.env.VITE_API_URL;
/** Several checkpoints in a row are sent together. */
const SYNC_DELAY_MS = 1500;

const shelf = ((): Shelf | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

/** Saved games and lasting progress, on this device and, when signed in, on the account. */
export const useSaves = defineStore('saves', () => {
  const store = new SaveStore(shelf);
  const slots = shallowRef<Slots>(store.slots);
  const profile = shallowRef<Profile>(store.profile);
  const durable = ref(true);
  const email = ref<string | null>(null);
  const status = ref<SyncStatus>('idle');
  let timer = 0;

  function mirror(): void {
    slots.value = store.slots;
    profile.value = store.profile;
    durable.value = store.durable;
  }

  const api = API_URL
    ? new ApiClient(API_URL, readSession(), (session) => {
        email.value = session?.email ?? null;
        try {
          if (session) shelf?.setItem(SESSION_KEY, JSON.stringify(session));
          else shelf?.removeItem?.(SESSION_KEY);
        } catch {
          // Signed in for this visit only.
        }
      }, undefined, { latest: readSession, alone: async (work) => (navigator.locks ? navigator.locks.request(SESSION_KEY, work) : work()) })
    : null;
  const service = api && new SyncService(store, api, (next) => (status.value = next), mirror);
  email.value = api?.session?.email ?? null;

  function sync(): void {
    clearTimeout(timer);
    void service?.sync();
  }

  function changed(): void {
    mirror();
    if (!api?.session) return;
    clearTimeout(timer);
    timer = window.setTimeout(sync, SYNC_DELAY_MS);
  }

  if (service) {
    window.addEventListener('online', sync);
    sync();
  }

  async function attempt(work: () => Promise<void>): Promise<AccountError | null> {
    try {
      await work();
      return null;
    } catch (error) {
      return error instanceof ApiError ? error.reason : 'offline';
    }
  }
  const signIn = (kind: 'login' | 'register', address: string, password: string): Promise<AccountError | null> =>
    attempt(async () => {
      await api![kind](address.trim(), password);
      sync();
    });
  const deleteAccount = (password: string): Promise<AccountError | null> => attempt(() => api!.deleteAccount(password));

  return {
    slots, profile, durable, email, status, sync, signIn, deleteAccount,
    accounts: api !== null,
    signOut: () => api?.logout(),
    get: (slot: SlotId): SaveRecord | null => (void slots.value, store.get(slot)),
    newest: (): SaveRecord | null => (void slots.value, store.newest()),
    save(slot: SlotId, state: GameState): void {
      store.save(slot, state);
      changed();
    },
    remove(slot: SlotId): void {
      store.remove(slot);
      changed();
    },
    /** True when the player had not seen this before. */
    collect(found: Partial<Profile>): boolean {
      const isNew = store.collect(found);
      if (isNew) changed();
      return isNew;
    },
  };
});

function readSession(): Session | null {
  try {
    const data = JSON.parse(shelf?.getItem(SESSION_KEY) ?? 'null') as Partial<Session> | null;
    const complete = data && [data.email, data.accessToken, data.refreshToken].every((v) => typeof v === 'string' && v !== '');
    return complete ? (data as Session) : null;
  } catch {
    return null;
  }
}
