// 色階對決的 Slack 設定：開房、操作按鈕、視窗與雙語說明。
import { applyColorDuel, COLOR_DUEL_TITLE, type ColorDuelAction, type ColorDuelState } from '../colorduel.js';
import { tx } from '../i18n/games/colorduel.js';
import type { GameDef } from './types.js';
import { parseRoomCommand } from './undercover.js';

const HELP = [
  '*色階對決指令*',
  '• `/game colorduel new`：開房，兩位真人加入後由房主開始',
  '• `/game colorduel hand`：私下開啟配置或出牌面板',
  '• `/game colorduel set 0 1 4 6 7`：私下提交配置（也可用視窗）',
  '• `/game colorduel cancel`：開局前由房主取消，開局後任一玩家皆可取消',
  '五個 0～7 的整數、每個最多用兩次、總和最多 18。由小到大對應 🔵 🟣 🟡 🟣 🔵。先手只亮色，後手出牌後一起翻開比大小，每回合交換先手。',
].join('\n');

const HELP_EN = [
  '*Color Duel commands*',
  '• `/game colorduel new`: open a room for two players. The host starts the game.',
  '• `/game colorduel hand`: reopen your private setup or play controls',
  '• `/game colorduel set 0 1 4 6 7`: submit your hand privately (or use the form)',
  '• `/game colorduel cancel`: the host can cancel before the game starts. Either player can cancel after it starts.',
  'Choose five integers from 0 to 7, at most two of each and a total of 18 or less. Sorted colors are 🔵 🟣 🟡 🟣 🔵. Show the lead color, reveal after the reply, and alternate who leads.',
].join('\n');

function parse(text: string, user: string, channel: string): ColorDuelAction | null {
  const [sub, ...args] = text.trim().split(/\s+/);
  if (sub === 'hand' && !args.length) return { type: 'hand', user };
  if (sub === 'set') return { type: 'set', user, text: args.join(' ') };
  return parseRoomCommand(text, user, channel) as ColorDuelAction | null;
}

function button(kind: string, value: string, user: string, channel: string): ColorDuelAction | null {
  if (kind === 'join' || kind === 'leave' || kind === 'start') return { type: kind, user };
  if (kind === 'rematch') return { type: 'rematch', user, channel };
  if (kind !== 'colorduel') return null;
  const setup = /^setup:(\d+)$/.exec(value);
  if (setup) return { type: 'setupModal', user, seq: Number(setup[1]) };
  const pick = /^pick:(\d+):([0-4])$/.exec(value);
  return pick ? { type: 'pick', user, seq: Number(pick[1]), slot: Number(pick[2]) } : null;
}

const REPO = 'https://github.com/eric0324/slack-gamebuddy';

export const colorDuel = {
  kind: 'colorduel' as const,
  emoji: '🔵',
  name: COLOR_DUEL_TITLE,
  players: '2 人',
  category: 'strategy',
  desc: '秘密分配點數，根據對手亮出的顏色猜大小',
  noBots: true,
  help: HELP,
  locales: {
    en: { name: 'Color Duel', players: '2 players', desc: 'Budget your hidden cards, then read your opponent’s colors', help: HELP_EN },
  },
  rulesUrls: {
    'zh-TW': `${REPO}#${encodeURIComponent('色階對決規則')}`,
    en: `${REPO}#color-duel-rules`,
  },
  apply: applyColorDuel,
  parse,
  button,
  modals: {
    colorDuelSetup: {
      action: (user, texts, context) => ({ type: 'set', user, text: texts[0] ?? '', seq: context ? Number(context) : NaN }),
      fallback: tx('zh-TW', 'setupFallback'),
      fallbackLocales: { en: tx('en', 'setupFallback') },
    },
  },
} satisfies GameDef<ColorDuelState, ColorDuelAction>;
