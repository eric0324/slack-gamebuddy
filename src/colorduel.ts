// 色階對決：配置和出牌由 engine 處理，Slack adapter 負責依事件的可見範圍發送。
import { cancelGame, joinRoom, leaveRoom, lobbyEvent, reply, runGame } from './common.js';
import { isBot, mention, type GameEvent, type Rng } from './engine.js';
import { t, type Lang } from './i18n/index.js';
import { tx } from './i18n/games/colorduel.js';

export const COLOR_DUEL_TITLE = '色階對決';
const COLORS = ['🔵', '🟣', '🟡', '🟣', '🔵'] as const;
const MAX_NUMBER = 7;
const BUDGET = 18;
const MAX_PLAYERS = 2;

type Player = { id: string; hand: (number | null)[]; score: number };

export interface ColorDuelState {
  game: 'colorduel';
  channel: string;
  host: string;
  phase: 'lobby' | 'setup' | 'lead' | 'reply' | 'ended';
  lang?: Lang;
  players: Player[];
  round: number;
  leader: 0 | 1;
  leadCard?: { slot: number; num: number };
  seq: number;
  timers: {};
  finished: boolean;
}

export type ColorDuelAction =
  | { type: 'new'; user: string; channel: string; lang?: Lang }
  | { type: 'rematch'; user: string; channel: string; lang?: Lang }
  | { type: 'join' | 'leave' | 'start' | 'cancel'; user: string }
  | { type: 'hand'; user: string }
  | { type: 'addBot' | 'removeBot'; user: string; count: number }
  | { type: 'setupModal'; user: string; seq: number }
  | { type: 'set'; user: string; text: string; seq?: number }
  | { type: 'pick'; user: string; slot: number; seq: number };

type PlayerAction = Extract<ColorDuelAction, { type: 'hand' | 'setupModal' | 'set' | 'pick' }>;
type RoomAction = Exclude<ColorDuelAction, { type: 'new' } | { type: 'rematch' }>;
type Ctx = { s: ColorDuelState; events: GameEvent[]; rng: Rng };
const newPlayer = (id: string): Player => ({ id, hand: [], score: 0 });
const isPlayer = (s: ColorDuelState, id: string) => s.players.some((p) => p.id === id);
const card = (slot: number, num: number) => `${COLORS[slot]} ${num}`;
const actor = (s: ColorDuelState) => s.players[s.phase === 'reply' ? 1 - s.leader : s.leader];

function parseHand(text: string): number[] | null {
  const parts = text.trim().split(/[\s,，、]+/);
  if (parts.length !== COLORS.length || parts.some((part) => !/^\d$/.test(part))) return null;
  const nums = parts.map(Number).sort((a, b) => a - b);
  if (nums.some((n, i) => n > MAX_NUMBER || (i >= 2 && n === nums[i - 2]))) return null;
  return nums.reduce((sum, n) => sum + n, 0) <= BUDGET ? nums : null;
}

function announce(c: Ctx, text: string) {
  c.events.push({ type: 'announce', thread: 'reply', text });
}

function privateHand(s: ColorDuelState, p: Player): string {
  return tx(s.lang, 'hand', { hand: p.hand.flatMap((n, slot) => n === null ? [] : [card(slot, n)]).join('　') });
}

function setupPrompt(c: Ctx, user: string) {
  const { s } = c;
  c.events.push({
    type: 'prompt', kind: 'colorduel', audience: 'ephemeral', user,
    text: tx(s.lang, 'setup'),
    options: [{ value: `setup:${s.seq}`, label: tx(s.lang, 'setupTitle') }],
  });
}

function pickPrompt(c: Ctx) {
  const { s } = c;
  const p = actor(s);
  c.events.push({
    type: 'prompt', kind: 'colorduel', audience: 'ephemeral', user: p.id,
    text: s.phase === 'lead' ? tx(s.lang, 'pickLead') : tx(s.lang, 'pickReply', { color: COLORS[s.leadCard!.slot] }),
    options: p.hand.flatMap((n, slot) => n === null ? [] : [{ value: `pick:${s.seq}:${slot}`, label: card(slot, n) }]),
  });
}

function nextRound(c: Ctx) {
  const { s } = c;
  s.round++;
  s.seq++;
  s.phase = 'lead';
  s.leadCard = undefined;
  announce(c, tx(s.lang, 'round', { round: s.round, player: mention(actor(s).id) }));
  pickPrompt(c);
}

function start(c: Ctx, user: string): boolean {
  const { s } = c;
  if (s.phase !== 'lobby') return reply(c, user, t(s.lang, 'room.started'));
  if (user !== s.host) return reply(c, user, tx(s.lang, 'onlyHostStart'));
  if (s.players.length !== MAX_PLAYERS) return reply(c, user, tx(s.lang, 'needPlayers'));
  s.phase = 'setup';
  s.leader = c.rng() < 0.5 ? 0 : 1;
  c.events.push(lobbyEvent(COLOR_DUEL_TITLE, s), {
    type: 'announce', thread: 'start', text: tx(s.lang, 'start', { players: s.players.map((p) => mention(p.id)).join(' · ') }),
  });
  for (const p of s.players) setupPrompt(c, p.id);
  return true;
}

function playerAction(c: Ctx, action: PlayerAction): boolean {
  const { s } = c;
  if ('seq' in action && action.seq !== undefined && action.seq !== s.seq) return false;
  const p = s.players.find((p) => p.id === action.user);
  if (!p) return reply(c, action.user, tx(s.lang, 'notPlayer'));

  if (action.type === 'hand') {
    if (s.phase === 'lobby') return reply(c, p.id, tx(s.lang, 'waitingStart'));
    if (s.phase === 'setup' && !p.hand.length) setupPrompt(c, p.id);
    else if (s.phase !== 'setup' && p === actor(s)) pickPrompt(c);
    else return reply(c, p.id, privateHand(s, p));
    return false;
  }

  if (action.type === 'pick') return pick(c, p, action.slot);
  if (s.phase !== 'setup') return reply(c, p.id, tx(s.lang, 'notSetup'));
  if (p.hand.length) return reply(c, p.id, tx(s.lang, 'setupLocked', { hand: privateHand(s, p) }));
  if (action.type === 'setupModal') {
    c.events.push({
      type: 'modal', to: p.id, kind: 'colorDuelSetup', context: String(s.seq),
      title: tx(s.lang, 'setupTitle'), label: tx(s.lang, 'setupLabel'),
    });
    return false;
  }

  const hand = parseHand(action.text);
  if (!hand) return reply(c, p.id, tx(s.lang, 'invalidSetup'));
  p.hand = hand;
  c.events.push({ type: 'ephemeral', to: p.id, text: tx(s.lang, 'setupLocked', { hand: privateHand(s, p) }) });
  announce(c, tx(s.lang, 'ready', { player: mention(p.id) }));
  if (s.players.every((p) => p.hand.length)) nextRound(c);
  return true;
}

function pick(c: Ctx, p: Player, slot: number): boolean {
  const { s } = c;
  if (s.phase !== 'lead' && s.phase !== 'reply') return false;
  const current = actor(s);
  if (p !== current) return reply(c, p.id, tx(s.lang, 'waitTurn', { player: mention(current.id) }));
  const num = p.hand[slot];
  if (num === undefined || num === null) return reply(c, p.id, tx(s.lang, 'noCard'));

  p.hand[slot] = null;
  c.events.push({ type: 'ephemeral', to: p.id, replace: true, text: tx(s.lang, 'locked', { card: card(slot, num) }) });
  if (s.phase === 'lead') {
    s.leadCard = { slot, num };
    s.phase = 'reply';
    s.seq++;
    announce(c, tx(s.lang, 'leadShown', { player: mention(p.id), color: COLORS[slot], next: mention(actor(s).id) }));
    pickPrompt(c);
  } else {
    reveal(c, p, slot, num);
  }
  return true;
}

function reveal(c: Ctx, follower: Player, slot: number, num: number) {
  const { s } = c;
  const leader = s.players[s.leader];
  const { slot: leadSlot, num: leadNum } = s.leadCard!;

  const winner = leadNum > num ? leader : num > leadNum ? follower : undefined;
  if (winner) winner.score++;
  const [a, b] = s.players;
  announce(c, [
    tx(s.lang, 'reveal', { a: mention(leader.id), cardA: card(leadSlot, leadNum), b: mention(follower.id), cardB: card(slot, num) }),
    winner ? tx(s.lang, 'point', { player: mention(winner.id) }) : tx(s.lang, 'tiedRound'),
    tx(s.lang, 'score', { a: mention(a.id), scoreA: a.score, b: mention(b.id), scoreB: b.score }),
  ].join('\n'));

  if (s.round < COLORS.length) {
    s.leader = s.leader === 0 ? 1 : 0;
    nextRound(c);
    return;
  }
  s.phase = 'ended';
  s.leadCard = undefined;
  s.finished = true;
  const matchWinner = a.score > b.score ? a : b.score > a.score ? b : undefined;
  announce(c, matchWinner ? tx(s.lang, 'win', { player: mention(matchWinner.id) }) : tx(s.lang, 'draw'));
  c.events.push(
    { type: 'result', players: [a.id, b.id], winners: matchWinner ? [matchWinner.id] : [] },
    { type: 'prompt', kind: 'rematch', audience: 'channel', text: t(s.lang, 'rematch.ask'), options: [{ value: 'rematch', label: t(s.lang, 'rematch.button') }] },
  );
}

function handle(c: Ctx, action: RoomAction): boolean {
  switch (action.type) {
    case 'join':
      return isBot(action.user) ? reply(c, action.user, tx(c.s.lang, 'noBots')) : joinRoom(c, COLOR_DUEL_TITLE, action.user, MAX_PLAYERS, newPlayer);
    case 'leave':
      return leaveRoom(c, COLOR_DUEL_TITLE, action.user);
    case 'start':
      return start(c, action.user);
    case 'cancel': {
      const { s } = c;
      if (s.phase === 'lobby') {
        const cancelled = cancelGame(c, action.user);
        if (cancelled) c.events.unshift(lobbyEvent(COLOR_DUEL_TITLE, s));
        return cancelled;
      }
      if (!isPlayer(s, action.user)) return reply(c, action.user, tx(s.lang, 'notPlayer'));
      s.phase = 'ended';
      s.leadCard = undefined;
      announce(c, tx(s.lang, 'cancelled', { player: mention(action.user) }));
      return true;
    }
    case 'addBot':
    case 'removeBot':
      return reply(c, action.user, tx(c.s.lang, 'noBots'));
    case 'hand':
    case 'setupModal':
    case 'set':
    case 'pick':
      return playerAction(c, action);
  }
}

export function applyColorDuel(state: ColorDuelState | undefined, action: ColorDuelAction, rng: Rng) {
  return runGame(state, action, rng, {
    finished: (s) => s.finished,
    isPlayer,
    createLobby(prev, host, channel) {
      const created: ColorDuelState = {
        game: 'colorduel', channel, host, phase: 'lobby', players: [newPlayer(host)],
        round: 0, leader: 0, seq: (prev?.seq ?? 0) + 1, timers: {}, finished: false,
      };
      return { state: created, events: [lobbyEvent(COLOR_DUEL_TITLE, created)] };
    },
    handle,
  });
}
