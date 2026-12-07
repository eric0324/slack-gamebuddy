import { cancelGame, joinRoom, leaveRoom, lobbyEvent, reply, runGame, shuffle, startTimer } from './common.js';
import { isBot, mention, type GameEvent, type Rng } from './engine.js';
import { CELEBRITY_QUESTIONS } from './celebrityQuestions.js';
import { tx } from './i18n/games/celebrity.js';
import type { Lang } from './i18n/index.js';

export const CELEBRITY_TITLE = '看圖猜名人';
export const MAX_CELEBRITY_PLAYERS = 8;
export const CELEBRITY_ROUNDS = 10;
export const CELEBRITY_ANSWER_SECONDS = 25;
const REVEAL_MS = 4_000;
const MAX_ANSWER_LENGTH = 80;
const RESERVE_QUESTIONS = 2;

export interface CelebrityState {
  channel: string;
  host: string;
  lang?: Lang;
  phase: 'lobby' | 'preparing' | 'question' | 'reveal' | 'ended';
  players: { id: string; score: number }[];
  questions: number[];
  reserveQuestions: number[];
  round: number;
  roundId: number;
  guesses: { user: string; correct: boolean }[];
  finished: boolean;
  timerSeq: number;
  timers: { phase?: number };
}

type RoomAction = { type: 'new' | 'rematch'; user: string; channel: string; lang?: Lang };
type GameAction =
  | { type: 'join' | 'leave' | 'cancel' | 'addBot' | 'removeBot'; user: string }
  | { type: 'start'; user: string }
  | { type: 'openAnswer'; user: string; roundId: number }
  | { type: 'answer'; user: string; text: string; roundId?: number }
  | { type: 'questionPublished'; roundId: number }
  | { type: 'questionFailed'; roundId: number; rateLimited?: boolean }
  | { type: 'timeout'; id: number };
export type CelebrityAction = RoomAction | GameAction;
type Ctx = { s: CelebrityState; events: GameEvent[]; rng: Rng };

const newPlayer = (id: string) => ({ id, score: 0 });
const isPlayer = (s: CelebrityState, user: string) => s.players.some((p) => p.id === user);
const questionOf = (s: CelebrityState) => CELEBRITY_QUESTIONS[s.questions[s.round - 1]];

function normalizeAnswer(text: string) {
  return text.normalize('NFKD').toLowerCase()
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '');
}

function createLobby(prev: CelebrityState | undefined, host: string, channel: string) {
  const state: CelebrityState = {
    channel, host, phase: 'lobby', players: [newPlayer(host)], questions: [], reserveQuestions: [],
    round: 0, guesses: [], finished: false,
    roundId: prev?.roundId ?? 0, timerSeq: prev?.timerSeq ?? 0, timers: {},
  };
  return { state, events: [lobbyEvent(CELEBRITY_TITLE, state)] };
}

function questionBoard(s: CelebrityState, text: string, open: boolean): GameEvent {
  return {
    type: 'prompt', kind: 'celebrity', audience: 'channel', ref: `celebrity:${s.roundId}`, text,
    celebrityPhoto: {
      url: questionOf(s).photo.imageUrl,
      title: tx(s.lang, 'photo'),
      ...(open ? { opensRound: s.roundId } : {}),
    },
    options: open ? [{ value: `answer:${s.roundId}`, label: tx(s.lang, 'answer') }] : [],
  };
}

function prepareQuestion(c: Ctx, replacement = false) {
  const { s } = c;
  s.phase = 'preparing';
  s.roundId++;
  s.guesses = [];
  s.timers = {};
  const text = [
    ...(replacement ? [tx(s.lang, 'questionReplaced')] : []),
    tx(s.lang, 'question', { round: s.round, total: s.questions.length }),
    tx(s.lang, 'instructions', { sec: CELEBRITY_ANSWER_SECONDS }),
  ];
  c.events.push(questionBoard(s, text.join('\n'), true));
}

function nextQuestion(c: Ctx) {
  c.s.round++;
  prepareQuestion(c);
}

function replaceQuestion(c: Ctx, rateLimited?: boolean) {
  const { s } = c;
  const replacement = rateLimited ? undefined : s.reserveQuestions.shift();
  if (replacement !== undefined) {
    s.questions[s.round - 1] = replacement;
    prepareQuestion(c, true);
    return;
  }
  s.phase = 'ended';
  s.timers = {};
  c.events.push({ type: 'announce', text: tx(s.lang, 'questionDeliveryEnded') });
}

function start(c: Ctx, user: string): boolean {
  const { s } = c;
  if (s.phase !== 'lobby') return false;
  if (user !== s.host) return reply(c, user, tx(s.lang, 'onlyHost'));
  const questions = shuffle(CELEBRITY_QUESTIONS.map((_, i) => i), c.rng);
  s.questions = questions.slice(0, CELEBRITY_ROUNDS);
  s.reserveQuestions = questions.slice(CELEBRITY_ROUNDS, CELEBRITY_ROUNDS + RESERVE_QUESTIONS);
  nextQuestion(c);
  c.events.unshift(lobbyEvent(CELEBRITY_TITLE, s));
  return true;
}

function closedBoard(s: CelebrityState, scoreLine?: string) {
  const q = questionOf(s);
  const { 'zh-TW': zh, en } = q.name;
  const displayName = s.lang === 'en' || en === zh ? en : `${zh} (${en})`;
  const name = displayName.replace(/\s*[·‧・]\s*/g, '');
  const lines = [tx(s.lang, 'reveal', { round: s.round, total: s.questions.length, name })];
  if (scoreLine) lines.push(scoreLine);
  lines.push(tx(s.lang, 'credit', {
    author: q.photo.author.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    file: q.photo.source,
    license: q.photo.license,
    licenseUrl: q.photo.licenseUrl,
    wikidata: `https://www.wikidata.org/wiki/${q.wikidataId}`,
  }));
  return questionBoard(s, lines.join('\n'), false);
}

function reveal(c: Ctx) {
  const { s } = c;
  const correct = s.guesses.filter((guess) => guess.correct).map((guess) => guess.user);
  for (const player of s.players) {
    if (correct.includes(player.id)) player.score++;
  }
  const scores = correct.length ? tx(s.lang, 'correct', { players: correct.map(mention).join(', ') }) : tx(s.lang, 'nobodyCorrect');
  c.events.push(closedBoard(s, scores));
  s.phase = 'reveal';
  startTimer(c, REVEAL_MS);
}

function finish(c: Ctx) {
  const { s } = c;
  s.phase = 'ended';
  s.finished = true;
  s.timers = {};
  let text = tx(s.lang, 'soloResult', { score: s.players[0].score, total: s.questions.length });
  if (s.players.length > 1) {
    const ranked = [...s.players].sort((a, b) => b.score - a.score);
    const best = ranked[0].score;
    const winners = best ? ranked.filter((p) => p.score === best).map((p) => p.id) : [];
    text = [
      tx(s.lang, 'rankTitle'),
      ...ranked.map((p) => tx(s.lang, 'score', { player: mention(p.id), score: p.score })),
      winners.length ? tx(s.lang, 'winners', { players: winners.map(mention).join(', ') }) : tx(s.lang, 'noWinner'),
    ].join('\n');
    c.events.push({ type: 'result', players: s.players.map((p) => p.id), winners });
  }
  c.events.push({ type: 'announce', text }, {
    type: 'prompt', kind: 'rematch', audience: 'channel', text: tx(s.lang, 'rematch'),
    options: [{ value: 'rematch', label: tx(s.lang, 'rematchButton') }],
  });
}

function canAnswer(c: Ctx, user: string, roundId?: number): boolean {
  const { s } = c;
  if (!isPlayer(s, user)) return reply(c, user, tx(s.lang, 'notPlayer'));
  if (roundId !== undefined && roundId !== s.roundId) return reply(c, user, tx(s.lang, 'closed'));
  if (s.phase === 'preparing') return reply(c, user, tx(s.lang, 'preparing'));
  if (s.phase !== 'question') return reply(c, user, tx(s.lang, 'closed'));
  if (s.guesses.some((guess) => guess.user === user)) return reply(c, user, tx(s.lang, 'alreadyAnswered'));
  return true;
}

function openAnswer(c: Ctx, user: string, roundId: number): boolean {
  if (!canAnswer(c, user, roundId)) return false;
  const { lang } = c.s;
  c.events.push({
    type: 'modal', to: user, kind: 'celebrityAnswer', context: String(roundId),
    title: tx(lang, 'modalTitle'), label: tx(lang, 'modalLabel'),
  });
  return false;
}

function answer(c: Ctx, action: Extract<GameAction, { type: 'answer' }>): boolean {
  const { s } = c;
  if (!canAnswer(c, action.user, action.roundId)) return false;
  const text = action.text.trim();
  const guess = normalizeAnswer(text);
  if (!guess || [...text].length > MAX_ANSWER_LENGTH) return reply(c, action.user, tx(s.lang, 'badAnswer', { max: MAX_ANSWER_LENGTH }));
  const q = questionOf(s);
  const correct = [q.name.en, q.name['zh-TW'], ...q.aliases].some((name) => normalizeAnswer(name) === guess);
  s.guesses.push({ user: action.user, correct });
  reply(c, action.user, tx(s.lang, 'submitted'));
  if (s.guesses.length === s.players.length) reveal(c);
  return true;
}

function handle(c: Ctx, action: GameAction): boolean {
  const { s } = c;
  switch (action.type) {
    case 'join':
      if (isBot(action.user)) return reply(c, action.user, tx(s.lang, 'noBots'));
      return joinRoom(c, CELEBRITY_TITLE, action.user, MAX_CELEBRITY_PLAYERS, newPlayer);
    case 'leave': return leaveRoom(c, CELEBRITY_TITLE, action.user);
    case 'start': return start(c, action.user);
    case 'addBot':
    case 'removeBot': return reply(c, action.user, tx(s.lang, 'noBots'));
    case 'cancel':
      if (action.user === s.host && s.phase === 'question') c.events.push(closedBoard(s));
      if (!cancelGame(c, action.user)) return false;
      if (s.round === 0) c.events.unshift(lobbyEvent(CELEBRITY_TITLE, s));
      return true;
    case 'openAnswer': return openAnswer(c, action.user, action.roundId);
    case 'answer': return answer(c, action);
    case 'questionPublished':
      if (s.phase !== 'preparing' || s.roundId !== action.roundId) return false;
      s.phase = 'question';
      startTimer(c, CELEBRITY_ANSWER_SECONDS * 1000);
      return true;
    case 'questionFailed':
      if (s.phase !== 'preparing' || s.roundId !== action.roundId) return false;
      replaceQuestion(c, action.rateLimited);
      return true;
    case 'timeout':
      if ((s.phase !== 'question' && s.phase !== 'reveal') || action.id !== s.timers.phase) return false;
      if (s.phase === 'question') reveal(c);
      else if (s.round === s.questions.length) finish(c);
      else nextQuestion(c);
      return true;
  }
}

export function applyCelebrity(state: CelebrityState | undefined, action: CelebrityAction, rng: Rng) {
  return runGame(state, action, rng, { finished: (s) => s.finished, isPlayer, createLobby, handle });
}
