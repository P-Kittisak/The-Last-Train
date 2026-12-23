import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';
import { Game } from '../../engine/core/Game';
import type { GameEvents, GamePhase, LoadStepId, PlayerState } from '../../engine/core/types';
import type { InputMode } from '../../engine/input/types';
import type { LineId } from '../../engine/story/content/dialogues';
import type { AchievementId, ChapterId, EndingId, ItemId, NoticeId, ObjectiveId, PromptId, SpeakerId } from '../../engine/story/ids';
import { createState, type GameState } from '../../engine/story/state';
import type { Modal, StoryEvent } from '../../engine/story/Story';
import { keepLoaded } from '../../offline/register';
import { SaveStore } from '../../save/SaveStore';
import { lineKey } from '../i18n/messages';
import { useSaves } from './saves';
import { useSettings } from './settings';

const NOTICE_MS = 3600;
const CARD_MS = 4200;
const TOAST_MS = 4500;
const IDLE: PlayerState = { crouching: false, sprinting: false, flashlight: false, hidden: false };

export interface Journey {
  ending: EndingId;
  playSeconds: number;
  documents: number;
  timesCaught: number;
}

/** Shows the front of a queue for a while, then the next. */
function useQueue<T>(duration: (item: T) => number) {
  const current = shallowRef<T | null>(null);
  let waiting: T[] = [];
  let timer = 0;
  const next = (): void => {
    current.value = waiting.shift() ?? null;
    if (current.value !== null) timer = window.setTimeout(next, duration(current.value));
  };
  return {
    current,
    push(item: T): void {
      waiting.push(item);
      if (current.value === null) next();
    },
    clear(): void {
      clearTimeout(timer);
      waiting = [];
      current.value = null;
    },
  };
}

/** Mirrors engine events into reactive state. Views read this and call methods on `game`. */
export const useSession = defineStore('session', () => {
  const settings = useSettings();
  const saves = useSaves();
  const game = shallowRef<Game | null>(null);
  const phase = ref<GamePhase>('title');
  const progress = ref<{ step: LoadStepId; ratio: number }>({ step: 'fonts', ratio: 0 });
  const prompt = ref<PromptId | null>(null);
  const player = ref<PlayerState>(IDLE);
  const inputMode = ref<InputMode>('desktop');
  const fps = ref(0);
  const error = ref<GameEvents['error'] | null>(null);

  const modal = shallowRef<Modal | null>(null);
  const objective = ref<ObjectiveId | null>(null);
  const bag = shallowRef<{ items: readonly (ItemId | null)[]; charges: number }>({ items: [], charges: 0 });
  const sanity = ref(100);
  const journey = shallowRef<Journey | null>(null);
  const notice = shallowRef<NoticeId | null>(null);
  let noticeTimer = 0;
  const readingTime = ({ line }: { line: LineId }): number => {
    const { length } = settings.t(lineKey(line));
    return 1800 + length * (settings.values.locale === 'ja' ? 130 : 62);
  };
  const subtitles = useQueue<{ speaker: SpeakerId; line: LineId }>(readingTime);
  const cards = useQueue<ChapterId>(() => CARD_MS);
  const toasts = useQueue<AchievementId>(() => TOAST_MS);
  /** The state the next train starts from. */
  let boarding: GameState | null = null;

  function start(canvas: HTMLCanvasElement): void {
    try {
      game.value = new Game(canvas, { ...settings.values });
    } catch (cause) {
      console.error('Could not start the engine', cause);
      error.value = 'webgl';
      return;
    }
    const { events } = game.value;
    inputMode.value = game.value.inputMode;
    events.on('phase', (next) => {
      phase.value = next;
      if (next === 'loading' || next === 'title') clear();
      if (next === 'ready') {
        refresh();
        void keepLoaded();
      }
    });
    events.on('progress', (value) => (progress.value = value));
    events.on('prompt', (value) => (prompt.value = value));
    events.on('player', (value) => (player.value = value));
    events.on('inputMode', (value) => (inputMode.value = value));
    events.on('fps', (value) => (fps.value = value));
    events.on('error', (value) => (error.value = value));
    events.on('sanity', (value) => (sanity.value = value));
    events.on('story', onStory);
    window.addEventListener('pagehide', keep);
    if (import.meta.env.DEV) Object.assign(window, { __game: game.value });
  }

  function stop(): void {
    window.removeEventListener('pagehide', keep);
    clear();
    game.value?.dispose();
    game.value = null;
  }

  function clear(): void {
    prompt.value = objective.value = modal.value = journey.value = null;
    player.value = IDLE;
    notice.value = null;
    clearTimeout(noticeTimer);
    subtitles.clear();
    cards.clear();
  }

  function refresh(): void {
    const story = game.value?.story;
    if (!story) return;
    objective.value = story.objective;
    bag.value = { items: [...story.state.inventory], charges: story.state.omamori };
    sanity.value = Math.round(story.state.sanity);
  }

  function announce(id: NoticeId): void {
    notice.value = id;
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => (notice.value = null), NOTICE_MS);
  }

  function onStory(event: StoryEvent): void {
    switch (event.type) {
      case 'state':
        return refresh();
      case 'modal':
        modal.value = event.modal;
        return;
      case 'notice':
        return announce(event.id);
      case 'subtitle':
        return subtitles.push({ speaker: event.speaker, line: event.line });
      case 'chapter':
        saves.collect({ chapters: [event.id] });
        return cards.push(event.id);
      case 'document':
        saves.collect({ documents: [event.id] });
        return;
      case 'achievement':
        if (saves.collect({ achievements: [event.id] })) toasts.push(event.id);
        return;
      case 'checkpoint':
        return keep();
      case 'ending': {
        const state = game.value!.story!.state;
        saves.collect({ endings: [event.id] });
        journey.value = { ending: event.id, playSeconds: state.playSeconds, documents: state.documents.length, timesCaught: state.timesCaught };
        subtitles.clear();
        return;
      }
      case 'gameOver':
        subtitles.clear();
    }
  }

  /** Writes the autosave, when there is a game to save. */
  function keep(): void {
    const state = game.value?.snapshot();
    if (state) saves.save('auto', state);
  }

  /** Saves by hand. */
  function saveTo(slot: '1' | '2' | '3'): void {
    const state = game.value?.snapshot();
    if (!state) return;
    saves.save(slot, state);
    announce('saved');
  }

  const newGame = (): GameState => createState(1 + Math.floor(Math.random() * 1e6));

  /** Chooses where the next train starts. A brand-new journey is saved at once, so there is always a way back. */
  function board(state: GameState, fresh: boolean): void {
    boarding = state;
    if (fresh) saves.save('auto', state);
  }

  /** Loads the chosen game, or the latest one after a page reload. */
  function depart(): void {
    const latest = saves.get('auto') ?? saves.newest();
    const state = boarding ?? (latest ? SaveStore.resume(latest) : newGame());
    boarding = null;
    void game.value?.loadTrain(state);
  }

  return {
    game, phase, progress, prompt, notice, player, inputMode, fps, error, modal, objective, bag, sanity, journey,
    subtitle: subtitles.current, card: cards.current, toast: toasts.current,
    start, stop, keep, saveTo, newGame, board, depart,
  };
});
