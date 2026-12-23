import type { SpeakerId } from '../ids';
import type { StoryContext } from '../Story';

export const DIALOGUE_IDS = ['oldwoman', 'oldwomanAgain', 'child', 'childAgain', 'inspection', 'waiter', 'waiterAgain', 'nurse', 'woman', 'yui', 'yuiAgain', 'final'] as const;
export type DialogueId = (typeof DIALOGUE_IDS)[number];

export const LINE_IDS = [
  'pa.ch1', 'pa.ch2', 'pa.ch5',
  'ren.wake', 'ren.ticket', 'ren.storage', 'ren.medical', 'ren.first', 'ren.loop', 'ren.loopBroken', 'ren.found', 'ren.alarm', 'ren.dark', 'ren.hunted',
  'oldwoman.1', 'oldwoman.2', 'oldwoman.3', 'oldwoman.kind', 'oldwoman.cold', 'oldwoman.again',
  'child.1', 'child.2', 'child.3', 'child.again',
  'conductor.ticket', 'conductor.oneway', 'conductor.yui', 'conductor.silent', 'conductor.done',
  'waiter.1', 'waiter.2', 'waiter.ate', 'waiter.refused', 'waiter.hint', 'waiter.again', 'waiter.lastorder',
  'nurse.1', 'nurse.2', 'nurse.truth', 'nurse.lie', 'nurse.end',
  'woman.1', 'woman.comb', 'woman.2',
  'yui.1', 'yui.2', 'yui.3', 'yui.promise', 'yui.doubt', 'yui.key', 'yui.loop', 'yui.again',
  'final.1', 'final.2', 'final.3', 'final.ask', 'final.name1', 'final.name2', 'final.name3',
] as const;
export type LineId = (typeof LINE_IDS)[number];

export const REPLY_IDS = [
  'oldwoman.sister', 'oldwoman.where', 'oldwoman.kind', 'oldwoman.cold',
  'child.who', 'child.lady',
  'conductor.show', 'conductor.askYui', 'conductor.silent',
  'waiter.eat', 'waiter.refuse',
  'nurse.truth', 'nurse.lie',
  'woman.give',
  'yui.promise', 'yui.doubt',
  'final.brake', 'final.seat', 'final.name', 'final.cap',
] as const;
export type ReplyId = (typeof REPLY_IDS)[number];

export interface DialogueReply {
  id: ReplyId;
  next?: string;
  when?(ctx: StoryContext): boolean;
  effect?(ctx: StoryContext): void;
}

export interface DialogueNode {
  speaker: SpeakerId;
  line: LineId;
  next?: string;
  replies?: readonly DialogueReply[];
  effect?(ctx: StoryContext): void;
}

export interface Dialogue {
  start: string;
  nodes: Readonly<Record<string, DialogueNode>>;
  after?(ctx: StoryContext): void;
}

/** The clues that spell out who the forty-fourth passenger was. */
export const knowsTheName = (ctx: StoryContext): boolean =>
  (['tag', 'lullaby', 'portrait'] as const).every((id) => ctx.state.documents.includes(id));
export const mayWearTheCap = (ctx: StoryContext): boolean => ctx.state.documents.length === 14 && ctx.has('combReturned');

export const DIALOGUES: Readonly<Record<DialogueId, Dialogue>> = {
  oldwoman: {
    start: '1',
    nodes: {
      1: { speaker: 'oldwoman', line: 'oldwoman.1', replies: [{ id: 'oldwoman.sister', next: '2' }, { id: 'oldwoman.where', next: '3' }] },
      2: { speaker: 'oldwoman', line: 'oldwoman.2', next: '3' },
      3: {
        speaker: 'oldwoman', line: 'oldwoman.3',
        replies: [
          { id: 'oldwoman.kind', next: 'kind', effect: (c) => c.choose('oldwoman', 'kind') },
          { id: 'oldwoman.cold', next: 'cold', effect: (c) => c.choose('oldwoman', 'cold') },
        ],
      },
      kind: { speaker: 'oldwoman', line: 'oldwoman.kind', effect: giveCharm },
      cold: { speaker: 'oldwoman', line: 'oldwoman.cold', effect: (c) => c.calm(-8) },
    },
    after: (c) => c.set('oldWomanMet'),
  },
  oldwomanAgain: { start: '1', nodes: { 1: { speaker: 'oldwoman', line: 'oldwoman.again' } } },
  child: {
    start: '1',
    nodes: {
      1: { speaker: 'child', line: 'child.1', replies: [{ id: 'child.who', next: '2' }, { id: 'child.lady', next: '3' }] },
      2: { speaker: 'child', line: 'child.2', next: '3' },
      3: { speaker: 'child', line: 'child.3' },
    },
    after: (c) => c.set('childMet'),
  },
  childAgain: { start: '1', nodes: { 1: { speaker: 'child', line: 'child.again' } } },
  inspection: {
    start: '1',
    nodes: {
      1: {
        speaker: 'conductor', line: 'conductor.ticket',
        replies: [
          { id: 'conductor.show', next: 'show', effect: (c) => c.choose('conductor', 'show') },
          { id: 'conductor.askYui', next: 'yui', effect: (c) => c.choose('conductor', 'ask') },
          { id: 'conductor.silent', next: 'silent', effect: (c) => c.choose('conductor', 'silent') },
        ],
      },
      yui: { speaker: 'conductor', line: 'conductor.yui', next: 'show' },
      silent: { speaker: 'conductor', line: 'conductor.silent', next: 'show', effect: (c) => c.calm(-10) },
      show: { speaker: 'conductor', line: 'conductor.oneway', next: 'done', effect: (c) => c.sound('punch') },
      done: { speaker: 'conductor', line: 'conductor.done' },
    },
    after: (c) => c.set('conductorMet'),
  },
  waiter: {
    start: '1',
    nodes: {
      1: { speaker: 'waiter', line: 'waiter.1', next: '2' },
      2: {
        speaker: 'waiter', line: 'waiter.2',
        replies: [
          { id: 'waiter.eat', next: 'ate', effect: (c) => { c.choose('meal', 'ate'); c.calm(30); } },
          { id: 'waiter.refuse', next: 'refused', effect: (c) => c.choose('meal', 'refused') },
        ],
      },
      ate: { speaker: 'waiter', line: 'waiter.ate', next: 'hint' },
      refused: { speaker: 'waiter', line: 'waiter.refused', next: 'hint' },
      hint: { speaker: 'waiter', line: 'waiter.hint' },
    },
    after: (c) => c.set('waiterMet'),
  },
  waiterAgain: { start: '1', nodes: { 1: { speaker: 'waiter', line: 'waiter.again' } } },
  nurse: {
    start: '1',
    nodes: {
      1: { speaker: 'nurse', line: 'nurse.1', next: '2' },
      2: {
        speaker: 'nurse', line: 'nurse.2',
        replies: [
          { id: 'nurse.truth', next: 'truth', effect: (c) => { c.choose('nurse', 'truth'); c.calm(10); } },
          { id: 'nurse.lie', next: 'lie', effect: (c) => { c.choose('nurse', 'lie'); c.calm(-10); } },
        ],
      },
      truth: { speaker: 'nurse', line: 'nurse.truth', next: 'end' },
      lie: { speaker: 'nurse', line: 'nurse.lie', next: 'end' },
      end: { speaker: 'nurse', line: 'nurse.end' },
    },
    after: (c) => c.set('nurseMet'),
  },
  woman: {
    start: '1',
    nodes: {
      1: { speaker: 'ren', line: 'woman.1', replies: [{ id: 'woman.give', next: '2' }] },
      2: { speaker: 'sayo', line: 'woman.comb', next: '3', effect: (c) => { c.take('comb'); c.sound('sob', 'm.woman'); } },
      3: { speaker: 'ren', line: 'woman.2' },
    },
    after: (c) => { c.set('combReturned'); c.achieve('comb'); c.calm(25); c.checkpoint(); },
  },
  yui: {
    start: '1',
    nodes: {
      1: { speaker: 'yui', line: 'yui.1', next: '2' },
      2: { speaker: 'yui', line: 'yui.2', next: '3' },
      3: {
        speaker: 'yui', line: 'yui.3',
        replies: [
          { id: 'yui.promise', next: 'promise', effect: (c) => { c.choose('yui', 'promise'); c.calm(20); } },
          { id: 'yui.doubt', next: 'doubt', effect: (c) => c.choose('yui', 'doubt') },
        ],
      },
      promise: { speaker: 'yui', line: 'yui.promise', next: 'key' },
      doubt: { speaker: 'yui', line: 'yui.doubt', next: 'key' },
      key: { speaker: 'yui', line: 'yui.key', next: 'loop' },
      loop: { speaker: 'yui', line: 'yui.loop' },
    },
    after: (c) => { c.set('yuiFound'); c.achieve('reunion'); c.checkpoint(); },
  },
  yuiAgain: { start: '1', nodes: { 1: { speaker: 'yui', line: 'yui.again' } } },
  final: {
    start: '1',
    nodes: {
      1: { speaker: 'conductor', line: 'final.1', next: '2' },
      2: { speaker: 'conductor', line: 'final.2', next: '3' },
      3: { speaker: 'conductor', line: 'final.3', next: 'ask' },
      ask: {
        speaker: 'ren', line: 'final.ask',
        replies: [
          { id: 'final.brake', effect: (c) => finish(c, 'normal') },
          { id: 'final.seat', effect: (c) => finish(c, 'bad') },
          { id: 'final.name', next: 'name1', when: knowsTheName },
          { id: 'final.cap', when: mayWearTheCap, effect: (c) => finish(c, 'secret') },
        ],
      },
      name1: { speaker: 'ren', line: 'final.name1', next: 'name2' },
      name2: { speaker: 'conductor', line: 'final.name2', next: 'name3' },
      name3: { speaker: 'sayo', line: 'final.name3', next: 'end' },
      end: { speaker: 'sayo', line: 'final.name3', effect: (c) => finish(c, 'true') },
    },
  },
};

function giveCharm(ctx: StoryContext): void {
  if (!ctx.holds('omamori') && ctx.give('omamori')) (ctx.state as { omamori: number }).omamori = 3;
}

function finish(ctx: StoryContext, ending: 'normal' | 'bad' | 'true' | 'secret'): void {
  ctx.choose('final', ending);
  ctx.sound(ending === 'normal' ? 'brake' : ending === 'bad' ? 'horn' : 'bell');
  ctx.end(ending);
}
