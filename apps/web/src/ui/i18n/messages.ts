import type { GameEvents, LoadStepId } from '../../engine/core/types';
import type { LineId, ReplyId } from '../../engine/story/content/dialogues';
import type { StationId } from '../../engine/story/content/puzzles';
import type {
  AchievementId, ChapterId, DocumentId, EndingId, ItemCategory, ItemId, NoticeId, ObjectiveId, PromptId, SpeakerId,
} from '../../engine/story/ids';
import { en } from './locales/en';
import { ja } from './locales/ja';
import { th } from './locales/th';

export const LOCALES = ['th', 'en', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { th: 'ไทย', en: 'English', ja: '日本語' };

export type MessageKey = keyof typeof en;
export type Messages = Readonly<Record<MessageKey, string>>;

export const MESSAGES: Readonly<Record<Locale, Messages>> = { en, th, ja };

// Adding an id to the engine without a translation is a compile error.
export const promptKey = (id: PromptId): MessageKey => `prompt.${id}`;
export const noticeKey = (id: NoticeId): MessageKey => `notice.${id}`;
export const loadingKey = (id: LoadStepId): MessageKey => `loading.${id}`;
export const errorKey = (id: GameEvents['error']): MessageKey => `error.${id}`;
export const speakerKey = (id: SpeakerId): MessageKey => `speaker.${id}`;
export const lineKey = (id: LineId): MessageKey => `line.${id}`;
export const replyKey = (id: ReplyId): MessageKey => `reply.${id}`;
export const objectiveKey = (id: ObjectiveId): MessageKey => `objective.${id}`;
export const stationKey = (id: StationId): MessageKey => `station.${id}`;
export const categoryKey = (id: ItemCategory): MessageKey => `category.${id}`;
/** Things with a name and a description. */
export const chapterKeys = (id: ChapterId): { number: MessageKey; name: MessageKey } => ({ number: `chapter.${id}`, name: `chapter.${id}.name` });
export const itemKeys = (id: ItemId): { name: MessageKey; text: MessageKey } => ({ name: `item.${id}`, text: `item.${id}.text` });
export const documentKeys = (id: DocumentId): { title: MessageKey; body: MessageKey } => ({ title: `doc.${id}.title`, body: `doc.${id}.body` });
export const endingKeys = (id: EndingId): { title: MessageKey; text: MessageKey } => ({ title: `ending.${id}`, text: `ending.${id}.text` });
export const achievementKeys = (id: AchievementId): { name: MessageKey; text: MessageKey } => ({ name: `achievement.${id}`, text: `achievement.${id}.text` });

export function preferredLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const match = LOCALES.find((locale) => language.toLowerCase().split('-')[0] === locale);
    if (match) return match;
  }
  return 'en';
}
