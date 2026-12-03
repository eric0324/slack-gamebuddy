// 間諜危機遊戲引擎：純邏輯，不碰任何 I/O。介面和誰是臥底一樣：applySpyfall(state, action, rng) → { state, events }。
import { isBot, mention, type GameEvent, type GifKey, type Rng } from './engine.js';
import { addBots, cancelGame, joinRoom, leaveRoom, lobbyEvent, removeBots, reply, runGame, shuffle } from './common.js';
import { LOCATIONS, QUESTIONS, SPY_ANSWERS } from './spyfallLocations.js';
import { LOCATIONS_EN, QUESTIONS_EN, SPY_ANSWERS_EN } from './spyfallLocationsEn.js';
import type { Lang } from './i18n/index.js';
import { tx } from './i18n/games/spyfall.js';

export const MIN_SPYFALL_PLAYERS = 4;
export const MAX_SPYFALL_PLAYERS = 10;
const TITLE = '間諜危機';
const QA_MS = 8 * 60_000;
const REMIND_MS = 60_000;
const STEP_MS = 40_000;
const VOTE_MS = 60_000;
const GUESS_MS = 60_000;
const TWIST_RATE = 0.3; // 雙間諜、糊塗蛋、情報員各自出現的機率
const DOUBLE_SPY_MIN = 7;
const TWIST_MIN = 5;
const BOT_CHAIN_LIMIT = 20; // bot 連續互問的上限，超過就改成等計時，避免無限接力

export type SPhase = 'lobby' | 'qa' | 'vote' | 'pkSpeech' | 'pkVote' | 'lastGuess' | 'ended';

export interface SPlayer {
  id: string;
  alive: boolean;
  role?: 'spy' | 'civilian';
  job?: string; // 平民的角色 (糊塗蛋是假地點的角色)
  twist?: 'confused' | 'informant'; // 特殊身分，都算平民陣營
  fakeLocation?: string; // 糊塗蛋拿到的假地點
}

export interface SState {
  game: 'spyfall';
  channel: string;
  host: string;
  phase: SPhase;
  players: SPlayer[];
  location?: string;
  winner?: 'spy' | 'civilian';
  accused?: string; // 被指控的間諜，只有他能在 lastGuess 猜
  timerSeq: number;
  qa?: { step: 'choose' | 'answer'; asker: string; target?: string; lastAsker?: string };
  votes: Record<string, string>;
  candidates: string[];
  voters: string[];
  speakers: string[];
  speaker?: string;
  usedAnswers: Record<string, string[]>;
  lastSpies: string[]; // 同頻道上一局的間諜，這局不會再當
  timers: { step?: number; remind?: number; total?: number };
  lang?: Lang;
}

export type SAction =
  | { type: 'new'; user: string; channel: string; lang?: Lang }
  | { type: 'join'; user: string }
  | { type: 'leave'; user: string }
  | { type: 'start'; user: string }
  | { type: 'cancel'; user: string }
  | { type: 'askTarget'; user: string; target: string }
  | { type: 'endAnswer'; user: string }
  | { type: 'skipSpeaker'; user: string }
  | { type: 'endDiscussion'; user: string }
  | { type: 'endSpeech'; user: string }
  | { type: 'dayVote'; user: string; target: string }
  | { type: 'guess'; user: string; location: string }
  | { type: 'addBot'; user: string; count: number }
  | { type: 'removeBot'; user: string; count: number }
  | { type: 'timeout'; id: number }
  | { type: 'rematch'; user: string; channel: string };

type GameAction = Exclude<SAction, { type: 'new' } | { type: 'rematch' }>;

interface Result {
  state: SState;
  events: GameEvent[];
}

interface Ctx {
  s: SState;
  events: GameEvent[];
  rng: Rng;
  botChain: number;
}

const pick = <T>(items: T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

// 地點庫依這局的語系
const DATA: Record<Lang, { locations: typeof LOCATIONS; questions: string[]; spyAnswers: string[] }> = {
  'zh-TW': { locations: LOCATIONS, questions: QUESTIONS, spyAnswers: SPY_ANSWERS },
  en: { locations: LOCATIONS_EN, questions: QUESTIONS_EN, spyAnswers: SPY_ANSWERS_EN },
};
const data = (s: SState) => DATA[s.lang ?? 'zh-TW'];

// 發牌：決定間諜人數、選間諜 (排除上一局的間諜)、抽一個地點，平民依序拿角色 (人比角色多時重複)
function deal(c: Ctx) {
  const s = c.s;
  const n = s.players.length;
  const spyCount = n >= DOUBLE_SPY_MIN && c.rng() < TWIST_RATE ? 2 : 1;
  const candidates = s.players.filter((p) => !s.lastSpies.includes(p.id));
  for (let i = 0; i < spyCount; i++) candidates.splice(Math.floor(c.rng() * candidates.length), 1)[0].role = 'spy';
  const location = pick(data(s).locations, c.rng);
  const jobs = shuffle(location.roles, c.rng);
  s.location = location.name;
  let k = 0;
  for (const p of s.players) {
    if (p.role === 'spy') continue;
    p.role = 'civilian';
    p.job = jobs[k++ % jobs.length];
  }
  const hints = dealTwists(c, location.name);
  c.events.push({
    type: 'announce',
    text: tx(s.lang, 'start', {
      players: s.players.map((p) => mention(p.id)).join(' '),
      n,
      spies: tx(s.lang, n >= DOUBLE_SPY_MIN ? 'spies2' : 'spies1'),
      twists: n >= TWIST_MIN ? tx(s.lang, 'twists') : '',
    }),
    gif: 'start',
  });
  const list = data(s).locations.map((l) => l.name).join(tx(s.lang, 'sep'));
  for (const p of s.players) {
    const text =
      p.role === 'spy'
        ? tx(s.lang, 'spyDm', { list }) + (n >= DOUBLE_SPY_MIN ? tx(s.lang, 'maybeMoreSpies') : '')
        : tx(s.lang, 'civilianDm', { location: p.fakeLocation ?? s.location!, job: p.job! }) + (hints[p.id] ?? '');
    c.events.push({ type: 'dm', to: p.id, text });
  }
}

// 特殊身分：糊塗蛋 (假地點＋假角色)、情報員 (知道間諜是兩人其中之一)，各自依機率從平民中選
// 回傳情報員要多收到的私訊內容
function dealTwists(c: Ctx, location: string): Record<string, string> {
  const s = c.s;
  const hints: Record<string, string> = {};
  if (s.players.length < TWIST_MIN) return hints;
  const plain = () => s.players.filter((p) => p.role === 'civilian' && !p.twist);
  if (c.rng() < TWIST_RATE) {
    const p = pick(plain(), c.rng);
    const fake = pick(data(s).locations.filter((l) => l.name !== location), c.rng);
    p.twist = 'confused';
    p.fakeLocation = fake.name;
    p.job = pick(fake.roles, c.rng);
  }
  if (c.rng() < TWIST_RATE) {
    const p = pick(plain(), c.rng);
    p.twist = 'informant';
    const spy = pick(spiesOf(s), c.rng);
    const other = pick(s.players.filter((q) => q.id !== p.id && q.role !== 'spy'), c.rng).id;
    const [a, b] = shuffle([spy, other], c.rng).map(mention);
    hints[p.id] = tx(s.lang, 'informantLine', { a, b });
  }
  return hints;
}

function startTimer(c: Ctx, ms: number): number {
  const id = ++c.s.timerSeq;
  c.events.push({ type: 'startTimer', id, ms });
  return id;
}

// 提問階段：隨機第一位提問者，總時長 8 分鐘 (剩 1 分鐘時提醒)
function startQa(c: Ctx) {
  const s = c.s;
  s.phase = 'qa';
  c.events.push({ type: 'announce', text: tx(s.lang, 'qaStart', { min: QA_MS / 60_000 }) });
  s.timers.remind = startTimer(c, QA_MS - REMIND_MS);
  askNext(c, pick(s.players, c.rng).id, undefined);
}

// 可以被問的人：除了自己和剛剛問自己的人
const targetsOf = (s: SState) => s.players.map((p) => p.id).filter((id) => id !== s.qa!.asker && id !== s.qa!.lastAsker);

function askNext(c: Ctx, asker: string, lastAsker: string | undefined) {
  const s = c.s;
  s.qa = { step: 'choose', asker, lastAsker };
  if (isBot(asker)) {
    if (c.botChain++ < BOT_CHAIN_LIMIT) ask(c, pick(targetsOf(s), c.rng));
    else s.timers.step = startTimer(c, STEP_MS);
    return;
  }
  c.events.push({
    type: 'prompt',
    kind: 'askTarget',
    audience: 'channel',
    text: tx(s.lang, 'askPrompt', { who: mention(asker), sec: STEP_MS / 1000 }),
    options: targetsOf(s).map((id) => ({ value: id, label: id })),
  });
  s.timers.step = startTimer(c, STEP_MS);
}

function ask(c: Ctx, target: string) {
  const s = c.s;
  const qa = s.qa!;
  s.qa = { ...qa, step: 'answer', target };
  const botAsks = () => {
    if (isBot(qa.asker)) c.events.push({ type: 'announce', text: tx(s.lang, 'botSays', { who: mention(qa.asker), line: pick(data(s).questions, c.rng) }) });
  };
  if (isBot(target)) {
    c.events.push({ type: 'announce', text: tx(s.lang, 'asks', { asker: mention(qa.asker), target: mention(target) }) });
    botAsks();
    botAnswer(c, target);
    askNext(c, target, qa.asker);
    return;
  }
  c.events.push({
    type: 'prompt',
    kind: 'endAnswer',
    audience: 'channel',
    text: tx(s.lang, 'asksPrompt', { asker: mention(qa.asker), target: mention(target), sec: STEP_MS / 1000 }),
    options: [{ value: target, label: tx(s.lang, 'doneAnswer') }],
  });
  botAsks();
  s.timers.step = startTimer(c, STEP_MS);
}

// bot 回答：平民用這局地點的描述句，間諜用模糊的回答 (同一位 bot 盡量不重複)
function botAnswer(c: Ctx, id: string) {
  const s = c.s;
  const me = s.players.find((p) => p.id === id)!;
  const where = me.fakeLocation ?? s.location; // 糊塗蛋用假地點回答
  const pool = me.role === 'spy' ? data(s).spyAnswers : data(s).locations.find((l) => l.name === where)!.hints;
  const used = (s.usedAnswers[id] ??= []);
  const fresh = pool.filter((h) => !used.includes(h));
  const line = pick(fresh.length ? fresh : pool, c.rng);
  used.push(line);
  c.events.push({ type: 'announce', text: tx(s.lang, 'botSays', { who: mention(id), line }) });
}

// 找出下一個輪到 bot 的行動：投票 (不投自己、不棄票)、PK 辯解、被指控的間諜猜地點
function nextBotAction(s: SState, rng: Rng): GameAction | null {
  if (s.phase === 'vote' || s.phase === 'pkVote') {
    const voter = s.voters.find((v) => isBot(v) && !s.votes[v]);
    if (voter) {
      const choices = s.candidates.filter((id) => id !== voter);
      return { type: 'dayVote', user: voter, target: choices.length ? pick(choices, rng) : 'abstain' };
    }
  }
  if (s.phase === 'pkSpeech' && s.speaker && isBot(s.speaker)) return { type: 'endSpeech', user: s.speaker };
  if (s.phase === 'lastGuess' && s.accused && isBot(s.accused)) return { type: 'guess', user: s.accused, location: pick(data(s).locations, rng).name };
  return null;
}

function runBots(c: Ctx) {
  for (let i = 0; i < 1000; i++) {
    const action = nextBotAction(c.s, c.rng);
    if (!action || !handle(c, action)) return;
  }
}

// 推進卡住的步驟：還沒選人就隨機選，正在回答就換被問的人提問
function advance(c: Ctx) {
  const qa = c.s.qa!;
  if (qa.step === 'choose') ask(c, pick(targetsOf(c.s), c.rng));
  else askNext(c, qa.target!, qa.asker);
}

function startVote(c: Ctx) {
  const s = c.s;
  s.qa = undefined;
  s.timers = {};
  const ids = s.players.map((p) => p.id);
  openVote(c, 'vote', ids, ids);
}

function openVote(c: Ctx, phase: 'vote' | 'pkVote', candidates: string[], voters: string[]) {
  const s = c.s;
  s.phase = phase;
  s.votes = {};
  s.candidates = candidates;
  s.voters = voters;
  c.events.push({
    type: 'prompt',
    kind: phase === 'vote' ? 'dayVote' : 'pkVote',
    audience: 'channel',
    text: tx(s.lang, phase === 'vote' ? 'vote' : 'pkVote'),
    options: [...candidates.map((id) => ({ value: id, label: id })), { value: 'abstain', label: tx(s.lang, 'abstain') }],
  });
  s.timers.step = startTimer(c, VOTE_MS);
}

function endVote(c: Ctx) {
  const s = c.s;
  const lines = s.voters.map((v) => {
    const t = s.votes[v] ?? 'abstain';
    return `${mention(v)} → ${t === 'abstain' ? tx(s.lang, 'abstain') : mention(t)}`;
  });
  c.events.push({ type: 'announce', text: tx(s.lang, 'voteResults', { lines: lines.join('\n') }) });
  const tally = new Map<string, number>();
  for (const t of Object.values(s.votes)) if (t !== 'abstain') tally.set(t, (tally.get(t) ?? 0) + 1);
  const max = Math.max(0, ...tally.values());
  const top = [...tally].filter(([, k]) => k === max).map(([id]) => id);
  if (top.length > 1 && s.phase === 'vote') {
    startPk(c, top);
    return;
  }
  if (top.length !== 1) {
    c.events.push({ type: 'announce', text: tx(s.lang, 'noAccused') });
    endGame(c, 'spy');
    return;
  }
  accuse(c, top[0]);
}

function startPk(c: Ctx, tied: string[]) {
  const s = c.s;
  s.phase = 'pkSpeech';
  s.candidates = tied;
  s.speakers = s.players.map((p) => p.id).filter((id) => tied.includes(id));
  c.events.push({ type: 'announce', text: tx(s.lang, 'pk', { tied: tied.map(mention).join(tx(s.lang, 'sep')) }), gif: 'pk' });
  nextSpeaker(c);
}

function nextSpeaker(c: Ctx) {
  const s = c.s;
  const id = s.speakers.shift();
  if (!id) {
    s.speaker = undefined;
    const voters = s.players.map((p) => p.id).filter((v) => !s.candidates.includes(v));
    openVote(c, 'pkVote', s.candidates, voters);
    return;
  }
  s.speaker = id;
  c.events.push({
    type: 'prompt',
    kind: 'endSpeech',
    audience: 'channel',
    text: tx(s.lang, 'defendPrompt', { who: mention(id), sec: STEP_MS / 1000 }),
    options: [{ value: id, label: tx(s.lang, 'endSpeech') }],
  });
  s.timers.step = startTimer(c, STEP_MS);
}

function accuse(c: Ctx, id: string) {
  const s = c.s;
  c.events.push({ type: 'announce', text: tx(s.lang, 'accused', { who: mention(id) }) });
  if (s.players.find((p) => p.id === id)!.role !== 'spy') {
    c.events.push({ type: 'announce', text: tx(s.lang, 'wrongPerson', { who: mention(id) }) });
    endGame(c, 'spy', 'duelLose');
    return;
  }
  s.phase = 'lastGuess';
  s.accused = id;
  s.timers = {};
  c.events.push({
    type: 'announce',
    gif: 'duelWin',
    text: tx(s.lang, 'spyCaught', { who: mention(id), sec: GUESS_MS / 1000 }),
  });
  s.timers.step = startTimer(c, GUESS_MS);
}

const normalize = (text: string) => text.trim().toLowerCase();
// 英文地點名稱有空白，比對時忽略空白和標點
const sameLocation = (s: SState, a: string, b: string) =>
  s.lang === 'en' ? a.toLowerCase().replace(/[^a-z0-9]/g, '') === b.toLowerCase().replace(/[^a-z0-9]/g, '') : normalize(a) === normalize(b);
const spiesOf = (s: SState) => s.players.filter((p) => p.role === 'spy').map((p) => p.id);
// 現在可以猜地點的人：提問中是任何一位間諜，被指控後只有被指控的間諜
const canGuess = (s: SState, user: string) => (s.phase === 'qa' && spiesOf(s).includes(user)) || (s.phase === 'lastGuess' && s.accused === user);

function finishGuess(c: Ctx, guesser: string, location: string | undefined) {
  const s = c.s;
  const spy = mention(guesser);
  const hit = location !== undefined && sameLocation(s, location, s.location!);
  let text: string;
  if (location === undefined) text = tx(s.lang, 'noGuess', { spy });
  else text = tx(s.lang, hit ? 'guessRight' : 'guessWrong', { spy, location: location.trim() });
  c.events.push({ type: 'announce', text });
  endGame(c, hit ? 'spy' : 'civilian', hit ? 'guessRight' : 'guessWrong');
}

// 結束：公開獲勝方、地點、間諜和每位平民的角色
// gif 是造成結束的時刻的 GIF，取代勝利 GIF
function endGame(c: Ctx, winner: 'spy' | 'civilian', gif?: GifKey) {
  const s = c.s;
  s.phase = 'ended';
  s.timers = {};
  s.winner = winner;
  const title = tx(s.lang, winner === 'civilian' ? 'civilianWin' : 'spyWin');
  const roster = s.players
    .filter((p) => p.role === 'civilian')
    .map((p) => {
      const args = { who: mention(p.id), job: p.job!, fake: p.fakeLocation ?? '' };
      return tx(s.lang, p.twist === 'confused' ? 'rosterConfused' : p.twist === 'informant' ? 'rosterInformant' : 'rosterLine', args);
    })
    .join('\n');
  c.events.push({ type: 'result', players: s.players.map((p) => p.id), winners: s.players.filter((p) => (p.role === 'spy') === (winner === 'spy')).map((p) => p.id) });
  c.events.push(
    {
      type: 'announce',
      text: tx(s.lang, 'end', { title, location: s.location!, spy: spiesOf(s).map(mention).join(tx(s.lang, 'sep')), roster }),
      gif: gif ?? (winner === 'civilian' ? 'goodWin' : 'wolvesWin'),
    },
    { type: 'prompt', kind: 'rematch', audience: 'channel', text: '要再來一局嗎？', options: [{ value: 'rematch', label: '再來一局' }] },
  );
}

function handle(c: Ctx, action: GameAction): boolean {
  const s = c.s;
  switch (action.type) {
    case 'join':
      return joinRoom(c, TITLE, action.user, MAX_SPYFALL_PLAYERS, (id) => ({ id, alive: true }));
    case 'leave':
      return leaveRoom(c, TITLE, action.user);
    case 'addBot':
      return addBots(c, TITLE, action.user, action.count, MAX_SPYFALL_PLAYERS, (id) => ({ id, alive: true }));
    case 'removeBot':
      return removeBots(c, TITLE, action.user, action.count);
    case 'start': {
      if (action.user !== s.host) return reply(c, action.user, tx(s.lang, 'onlyHostStart'));
      if (s.phase !== 'lobby') return false;
      const n = s.players.length;
      if (n < MIN_SPYFALL_PLAYERS) return reply(c, action.user, tx(s.lang, 'notEnough', { n, min: MIN_SPYFALL_PLAYERS }));
      c.events.push(lobbyEvent(TITLE, { ...s, phase: 'qa' }));
      deal(c);
      startQa(c);
      return true;
    }
    case 'cancel':
      return cancelGame(c, action.user);
    case 'askTarget': {
      if (s.phase !== 'qa' || s.qa!.step !== 'choose') return false;
      if (action.user !== s.qa!.asker) return reply(c, action.user, tx(s.lang, 'notYourAsk'));
      if (!targetsOf(s).includes(action.target)) return false;
      ask(c, action.target);
      return true;
    }
    case 'endAnswer': {
      if (s.phase !== 'qa' || s.qa!.step !== 'answer') return false;
      if (action.user !== s.qa!.target) return reply(c, action.user, tx(s.lang, 'notYourAnswer'));
      advance(c);
      return true;
    }
    case 'skipSpeaker': {
      if (s.phase !== 'qa') return false;
      if (action.user !== s.host) return reply(c, action.user, tx(s.lang, 'onlyHostSkip'));
      advance(c);
      return true;
    }
    case 'endDiscussion': {
      if (s.phase !== 'qa') return false;
      if (action.user !== s.host) return reply(c, action.user, tx(s.lang, 'onlyHostVote'));
      startVote(c);
      return true;
    }
    case 'endSpeech': {
      if (s.phase !== 'pkSpeech') return false;
      if (action.user !== s.speaker) return reply(c, action.user, tx(s.lang, 'notYourTurn'));
      if (isBot(action.user)) c.events.push({ type: 'announce', text: tx(s.lang, 'botSays', { who: mention(action.user), line: tx(s.lang, 'botDefend') }) });
      nextSpeaker(c);
      return true;
    }
    case 'dayVote': {
      if (s.phase !== 'vote' && s.phase !== 'pkVote') return false;
      if (!s.players.some((p) => p.id === action.user)) return false;
      if (!s.voters.includes(action.user)) return reply(c, action.user, tx(s.lang, 'pkNoVote'));
      if (action.target !== 'abstain' && !s.candidates.includes(action.target)) return false;
      s.votes[action.user] = action.target;
      const choice = action.target === 'abstain' ? tx(s.lang, 'youAbstained') : tx(s.lang, 'youVoted', { who: mention(action.target) });
      c.events.push({ type: 'ephemeral', to: action.user, text: choice });
      if (s.voters.every((v) => s.votes[v])) endVote(c);
      return true;
    }
    case 'guess': {
      if (!canGuess(s, action.user)) return reply(c, action.user, tx(s.lang, 'cannotGuess'));
      finishGuess(c, action.user, action.location);
      return true;
    }
    case 'timeout': {
      if (action.id !== s.timers.step && action.id !== s.timers.remind && action.id !== s.timers.total) return false;
      if (s.phase === 'vote' || s.phase === 'pkVote') endVote(c);
      else if (s.phase === 'pkSpeech') nextSpeaker(c);
      else if (s.phase === 'lastGuess') finishGuess(c, s.accused!, undefined);
      else if (s.phase === 'qa' && action.id === s.timers.step) advance(c);
      else if (s.phase === 'qa' && action.id === s.timers.remind) {
        c.events.push({ type: 'announce', text: tx(s.lang, 'oneMinute') });
        s.timers.remind = undefined;
        s.timers.total = startTimer(c, REMIND_MS);
      } else if (s.phase === 'qa' && action.id === s.timers.total) startVote(c);
      else return false;
      return true;
    }
  }
}

export function applySpyfall(state: SState | undefined, action: SAction, rng: Rng): Result {
  return runGame(state, action, rng, {
    finished: (s) => !!s.winner,
    isPlayer: (s, user) => s.players.some((p) => p.id === user),
    createLobby,
    handle,
    afterChange: runBots,
    extra: { botChain: 0 },
  });
}

function createLobby(prev: SState | undefined, host: string, channel: string): Result {
  const created: SState = {
    game: 'spyfall',
    channel,
    host,
    phase: 'lobby',
    players: [{ id: host, alive: true }],
    timerSeq: prev?.timerSeq ?? 0,
    votes: {},
    candidates: [],
    voters: [],
    speakers: [],
    usedAnswers: {},
    lastSpies: prev?.players.some((p) => p.role === 'spy') ? prev.players.filter((p) => p.role === 'spy').map((p) => p.id) : (prev?.lastSpies ?? []),
    timers: {},
  };
  return { state: created, events: [lobbyEvent(TITLE, created)] };
}
