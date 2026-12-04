import {
  applyCelebrity, CELEBRITY_ANSWER_SECONDS, CELEBRITY_TITLE, DEFAULT_CELEBRITY_ROUNDS, MAX_CELEBRITY_PLAYERS,
  type CelebrityAction, type CelebrityState,
} from '../celebrity.js';
import { CELEBRITY_QUESTIONS } from '../celebrityQuestions.js';
import { tx } from '../i18n/games/celebrity.js';
import type { GameDef } from './types.js';
import { parseRoomCommand } from './undercover.js';

const MAX_ROUNDS = CELEBRITY_QUESTIONS.length;
const RULES = 'https://github.com/eric0324/slack-gamebuddy';

const HELP = [
  '*看圖猜名人指令*',
  '• `/game celebrity new` 開房。',
  `• \`/game celebrity start [回合數]\` 由房主開局。預設 ${DEFAULT_CELEBRITY_ROUNDS} 題，可指定 1～${MAX_ROUNDS} 題。`,
  `• 按「作答」或用 \`/game celebrity answer <名字>\` 私下交答案。每題 ${CELEBRITY_ANSWER_SECONDS} 秒，只能答一次。`,
  '• `/game celebrity cancel` 由房主取消遊戲。',
  '支援中英文姓名與常見別名。每答對一題得 1 分，最高分獲勝。',
].join('\n');

const HELP_EN = [
  '*Guess the Celebrity commands*',
  '• `/game celebrity new` opens a room.',
  `• \`/game celebrity start [rounds]\` starts the game. The host can choose 1–${MAX_ROUNDS} rounds. The default is ${DEFAULT_CELEBRITY_ROUNDS}.`,
  `• Press Answer or use \`/game celebrity answer <name>\` to guess privately. Each player has one guess and ${CELEBRITY_ANSWER_SECONDS} seconds per round.`,
  '• `/game celebrity cancel` cancels the game (host).',
  'Chinese names, English names, and common aliases are accepted. Score 1 point per correct answer. Highest score wins.',
].join('\n');

function parse(text: string, user: string, channel: string): CelebrityAction | null {
  const [sub, ...args] = text.trim().split(/\s+/);
  if (sub === 'answer') return args.length ? { type: 'answer', user, text: args.join(' ') } : null;
  if (sub === 'start' && args.length) {
    return args.length === 1 && /^\d+$/.test(args[0]) ? { type: 'start', user, rounds: Number(args[0]) } : null;
  }
  return parseRoomCommand(text, user, channel) as CelebrityAction | null;
}

function button(kind: string, value: string, user: string, channel: string): CelebrityAction | null {
  if (kind === 'join' || kind === 'leave' || kind === 'start') return { type: kind, user };
  if (kind === 'rematch') return { type: 'rematch', user, channel };
  const match = kind === 'celebrity' && /^answer:(\d+)$/.exec(value);
  return match ? { type: 'openAnswer', user, roundId: Number(match[1]) } : null;
}

export const celebrity = {
  kind: 'celebrity' as const,
  emoji: '📸',
  name: CELEBRITY_TITLE,
  players: `1～${MAX_CELEBRITY_PLAYERS} 人`,
  category: 'party',
  desc: '看照片猜台灣與世界各地的藝人和政治人物，答對得分',
  noBots: true,
  help: HELP,
  locales: {
    en: {
      name: 'Guess the Celebrity', players: `1–${MAX_CELEBRITY_PLAYERS} players`,
      desc: 'Identify entertainers and political figures from around the world by their photos', help: HELP_EN,
    },
  },
  rulesUrls: {
    'zh-TW': `${RULES}#${encodeURIComponent('看圖猜名人規則')}`,
    en: `${RULES}#guess-the-celebrity-rules`,
  },
  apply: applyCelebrity,
  parse,
  button,
  modals: {
    celebrityAnswer: {
      action: (user, texts, context) => ({ type: 'answer', user, text: texts[0] ?? '', roundId: Number(context) }),
      fallback: tx('zh-TW', 'modalFallback'),
      fallbackLocales: { en: tx('en', 'modalFallback') },
    },
  },
} satisfies GameDef<CelebrityState, CelebrityAction>;
