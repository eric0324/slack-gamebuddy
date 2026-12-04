// 狼人殺以外的遊戲接上 Slack adapter 的共同介面：每款遊戲一個 GameDef，集中在 src/games/<遊戲>.ts
import type { GameEvent, Rng } from '../engine.js';
import type { Lang } from '../i18n/index.js';

export const WIKI = 'https://github.com/eric0324/slack-gamebuddy/wiki';
export const DISCUSSIONS = 'https://github.com/eric0324/slack-gamebuddy/discussions';

export type Category = 'deduction' | 'bluff' | 'party' | 'team' | 'coop' | 'strategy';

export interface GameDef<S extends { phase: string }, A extends { type: string }> {
  kind: string;
  emoji: string;
  name: string;
  players: string; // 例如「3～6 人」
  category: Category;
  desc: string; // 大廳的一句介紹
  noBots?: boolean; // 遊戲清單那一行加「(不支援 bot)」
  locales?: Partial<Record<Lang, { name: string; players: string; desc: string; help: string }>>; // 有填的語系才算翻譯好；zh-TW 用上面的欄位
  rulesUrls?: Partial<Record<Lang, string>>; // 隨 repo 維護的規則，可覆蓋預設 wiki 連結
  help: string; // `/game <遊戲> help` 的指令說明
  apply(state: S | undefined, action: A, rng: Rng): { state: S; events: GameEvent[] };
  parse(text: string, user: string, channel: string): A | null;
  button(kind: string, value: string, user: string, channel: string): A | null;
  modals?: Record<string, { action(user: string, texts: string[], context?: string): A; fallback: string; fallbackLocales?: Partial<Record<Lang, string>> }>; // 視窗種類 → action；fallback 是視窗打不開時的提示 (fallbackLocales 是其他語系的版本)
  chat?(user: string, text: string): A; // 頻道裡的一般訊息
}
