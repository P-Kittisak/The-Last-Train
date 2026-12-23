import type { DocumentId } from '../story/ids';

/** Headings only: the readable text is shown on screen, in the player's language. */
export const PAPER_TITLES: Readonly<Record<DocumentId, { title: string; paper: string; ink: string; landscape?: boolean }>> = {
  note: { title: '終電', paper: '#d8d2c0', ink: '#22252c' },
  routemap: { title: '黒月線 路線図', paper: '#ddd9c6', ink: '#1c2b4a', landscape: true },
  fare: { title: 'きっぷのご案内', paper: '#e2dcc4', ink: '#7a1d14' },
  oldticket: { title: '黒月ゆき 61.12.23', paper: '#c98f6a', ink: '#3a1a10', landscape: true },
  newspaper: { title: '黒月隧道 列車事故', paper: '#c9c2ac', ink: '#1a1815' },
  kitchen: { title: '食堂車 伝票', paper: '#ddd6bd', ink: '#2a3a5a' },
  tag: { title: '小夜', paper: '#c8a878', ink: '#2a1a10' },
  letter: { title: '前略', paper: '#d9d0b8', ink: '#24303f' },
  nurse: { title: '看護日誌', paper: '#dcdccb', ink: '#223a33' },
  lullaby: { title: '子守唄', paper: '#dccfae', ink: '#4a2424' },
  yuidiary: { title: '結衣', paper: '#d9d2c8', ink: '#33408a' },
  manifest: { title: '乗客名簿 四十四', paper: '#cfc6a8', ink: '#1f1c18' },
  portrait: { title: '', paper: '#c4b695', ink: '#2a2018' },
  orders: { title: '運転命令', paper: '#d6cfb4', ink: '#5a1210' },
};
export const PAPER_TEXT = Object.values(PAPER_TITLES).map((p) => p.title).join('') + '精算機きっぷ非常';
