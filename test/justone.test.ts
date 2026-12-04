import { describe, expect, it } from 'vitest';
import { type GameEvent } from '../src/engine.js';
import { applyJustOne, type JAction, type JState } from '../src/justone.js';
import { CODENAMES_WORDS_BY_LANG } from '../src/codenamesWords.js';
import { justOne } from '../src/games/justone.js';

const rng = () => 0.99999;

function run(actions: JAction[], start?: JState, r: () => number = rng) {
  let state = start;
  let events: GameEvent[] = [];
  for (const action of actions) {
    const result = applyJustOne(state, action, r);
    state = result.state;
    events = result.events;
  }
  return { state: state!, events };
}

const lobbyWith = (n: number) =>
  run([
    { type: 'new', user: 'p1', channel: 'C1' },
    ...Array.from({ length: n - 1 }, (_, i) => ({ type: 'join', user: `p${i + 2}` }) as JAction),
  ]);
const ephemeralTo = (events: GameEvent[], user: string) => events.find((e) => e.type === 'ephemeral' && e.to === user);
const announces = (events: GameEvent[]) =>
  events.filter((e) => e.type === 'announce').map((e) => (e as { text: string }).text);
const dmTo = (events: GameEvent[], user: string) => events.find((e) => e.type === 'dm' && e.to === user) as { text: string } | undefined;

describe('justone/setup: 一字千金的房間', () => {
  it('開房：公告標示一字千金', () => {
    const { state, events } = run([{ type: 'new', user: 'A', channel: 'C1' }]);
    expect(state).toMatchObject({ game: 'justone', host: 'A', phase: 'lobby' });
    expect(events).toContainEqual({ type: 'lobby', title: '一字千金', host: 'A', players: ['A'], open: true });
  });

  it('人數不足 3 人不能開始；7 人滿', () => {
    const { state, events } = run([{ type: 'start', user: 'p1' }], lobbyWith(2).state);
    expect(state.phase).toBe('lobby');
    expect(ephemeralTo(events, 'p1')).toMatchObject({ text: expect.stringContaining('至少需要 3 人') });
    const full = run([{ type: 'join', user: 'x' }], lobbyWith(7).state);
    expect(full.state.players).toHaveLength(7);
    expect(ephemeralTo(full.events, 'x')).toMatchObject({ text: expect.stringContaining('房間已滿') });
  });

  it('不支援 bot', () => {
    expect(ephemeralTo(run([{ type: 'addBot', user: 'p1', count: 1 }], lobbyWith(2).state).events, 'p1')).toMatchObject({
      text: '一字千金不支援 bot。',
    });
  });

  it('加入、離開、房主離開取消、房主取消；非房主不能開始', () => {
    const lobby = lobbyWith(3).state;
    expect(run([{ type: 'leave', user: 'p3' }], lobby).state.players).toHaveLength(2);
    expect(run([{ type: 'leave', user: 'p1' }], lobby).state.phase).toBe('ended');
    expect(run([{ type: 'cancel', user: 'p1' }], lobby).state.phase).toBe('ended');
    expect(ephemeralTo(run([{ type: 'start', user: 'p2' }], lobby).events, 'p2')).toBeDefined();
  });
});

// rng 固定：牌堆是詞庫最前面的 13 個詞 (不洗牌)，第一位猜詞的是最後一位玩家
const started = (n: number, r: () => number = rng) => run([{ type: 'start', user: 'p1' }], lobbyWith(n).state, r);

describe('justone/setup: 牌堆', () => {
  it('13 張不重複的詞，隨機第一位猜詞的人', () => {
    const { state, events } = started(4);
    expect(state.deck.length + 1).toBe(13);
    expect(new Set([...state.deck, state.word]).size).toBe(13);
    expect(state.guesser).toBe(3);
    const text = announces(events).join('\n');
    expect(text).toContain('13 張');
    expect(text).toContain('第 1 張：<@p4> 猜詞');
  });

  it('牌堆和第一位都是隨機的', () => {
    const a = started(4, () => 0).state;
    const b = started(4).state;
    expect(a.guesser).not.toBe(b.guesser);
    expect(a.word).not.toBe(b.word);
  });
});

const lastTimer = (events: GameEvent[]) => (events.filter((e) => e.type === 'startTimer') as { id: number; ms: number }[]).at(-1)!;
const clue = (user: string, word: string, s: JState) => run([{ type: 'clue', user, word }], s);
const clues = (pairs: [string, string][], s: JState) => run(pairs.map(([user, word]) => ({ type: 'clue', user, word }) as JAction), s);

const guessing = () => clues([['p1', 'a'], ['p2', 'b'], ['p3', 'c']], started(4).state).state;
const prompt = (events: GameEvent[]) => events.find((e) => e.type === 'prompt' && e.kind === 'justone') as Extract<GameEvent, { type: 'prompt' }> | undefined;
const modalTo = (events: GameEvent[], user: string) => events.find((e) => e.type === 'modal' && e.to === user);

// 4 人局：p4 猜詞，p1～p3 給提示
describe('justone/rounds: 給提示', () => {
  it('私訊其他人這輪的詞，猜詞的人沒有；90 秒', () => {
    const { state, events } = started(4);
    for (const id of ['p1', 'p2', 'p3']) expect(dmTo(events, id)!.text).toContain(`「${state.word}」`);
    expect(dmTo(events, 'p4')).toBeUndefined();
    expect(lastTimer(events).ms).toBe(90_000);
  });

  it('給提示：只有自己看到已收到，頻道公告人數；可以覆蓋', () => {
    const s = started(4).state;
    const { state, events } = clue('p1', '牛頓', s);
    expect(state.clues).toEqual({ p1: '牛頓' });
    expect(ephemeralTo(events, 'p1')).toMatchObject({ text: expect.stringContaining('已收到') });
    expect(announces(events).at(-1)).toContain('1／3');
    expect(announces(events).join('\n')).not.toContain('牛頓');
    expect(clue('p1', '紅色', state).state.clues).toEqual({ p1: '紅色' });
  });

  it('猜詞的人、不在遊戲裡的人不能給；提示不能有空白', () => {
    const s = started(4).state;
    expect(ephemeralTo(clue('p4', '水果', s).events, 'p4')).toMatchObject({ text: expect.stringContaining('不能給提示') });
    expect(clue('x', '水果', s).state.clues).toEqual({});
    expect(ephemeralTo(clue('p1', '水 果', s).events, 'p1')).toMatchObject({ text: expect.stringContaining('一個詞') });
  });

  it('所有人都給了，或 90 秒到了，就結束給提示', () => {
    expect(clues([['p1', 'a'], ['p2', 'b'], ['p3', 'c']], started(4).state).state.phase).toBe('guess');
    const st = started(4);
    expect(run([{ type: 'timeout', id: lastTimer(st.events).id }], clue('p1', 'a', st.state).state).state.phase).toBe('guess');
  });
});

describe('justone/rounds: 用視窗給提示和猜詞', () => {
  it('回合公告下方有「✏️ 給提示」按鈕', () => {
    expect(prompt(started(4).events)).toMatchObject({ audience: 'channel', options: [{ value: 'clue', label: '✏️ 給提示' }] });
  });

  it('給提示的人按「給提示」跳出視窗，state 不變', () => {
    const s = started(4).state;
    const { state, events } = run([{ type: 'openClue', user: 'p1' }], s);
    expect(state).toBe(s);
    expect(modalTo(events, 'p1')).toMatchObject({ kind: 'justoneClue', title: '給提示' });
  });

  it('猜詞的人、局外人、非給提示階段按「給提示」不跳出視窗，只讓自己看到原因', () => {
    const s = started(4).state;
    const guesser = run([{ type: 'openClue', user: 'p4' }], s).events;
    expect(modalTo(guesser, 'p4')).toBeUndefined();
    expect(ephemeralTo(guesser, 'p4')).toMatchObject({ text: expect.stringContaining('不能給提示') });
    expect(run([{ type: 'openClue', user: 'x' }], s).events.some((e) => e.type === 'modal')).toBe(false);
    const late = run([{ type: 'openClue', user: 'p1' }], guessing()).events;
    expect(modalTo(late, 'p1')).toBeUndefined();
    expect(ephemeralTo(late, 'p1')).toMatchObject({ text: expect.stringContaining('不能給提示') });
  });

  it('猜詞的人按「猜詞」跳出視窗；其他人、非猜詞階段只看到原因', () => {
    expect(modalTo(run([{ type: 'openGuess', user: 'p4' }], guessing()).events, 'p4')).toMatchObject({ kind: 'justoneGuess', title: '猜詞' });
    const other = run([{ type: 'openGuess', user: 'p1' }], guessing()).events;
    expect(modalTo(other, 'p1')).toBeUndefined();
    expect(ephemeralTo(other, 'p1')).toMatchObject({ text: '現在不是你猜詞。' });
    const early = run([{ type: 'openGuess', user: 'p4' }], started(4).state).events;
    expect(modalTo(early, 'p4')).toBeUndefined();
    expect(ephemeralTo(early, 'p4')).toMatchObject({ text: '現在不是你猜詞。' });
  });
});

describe('justone/rounds: 刪除重複的提示', () => {
  it('重複的提示全部刪掉，只公開留下的提示和給的人、被刪掉幾個', () => {
    const { events } = clues([['p1', '水果'], ['p2', '水果'], ['p3', '牛頓']], started(4).state);
    const text = announces(events).at(-1)!;
    expect(text).toContain('<@p3>「牛頓」');
    expect(text).not.toContain('水果');
    expect(text).toContain('2 個提示');
  });

  it('去掉前後空白、英文不分大小寫後相同就算重複；和答案相同的也刪掉', () => {
    const s = started(4).state;
    const { events } = clues([['p1', 'Apple'], ['p2', ' apple '], ['p3', s.word!]], s);
    const text = announces(events).at(-1)!;
    expect(text).toContain('3 個提示');
    expect(text).toContain('沒有留下任何提示');
  });

  it('公告後頻道出現「💬 猜詞」和「跳過」按鈕', () => {
    const { events } = clues([['p1', 'a'], ['p2', 'b'], ['p3', 'c']], started(4).state);
    expect(prompt(events)).toMatchObject({ audience: 'channel', options: [{ value: 'guess', label: '💬 猜詞' }, { value: 'skip', label: '跳過' }] });
  });
});

const guess = (user: string, word: string, s: JState) => run([{ type: 'guess', user, word }], s);

describe('justone/rounds: 猜詞與計分', () => {
  it('猜對 (忽略前後空白和大小寫)：得分，公開答案和被刪掉的提示，換下一位猜詞', () => {
    const s = clues([['p1', '水果'], ['p2', '水果'], ['p3', '牛頓']], started(4).state).state;
    const { state, events } = guess('p4', ` ${s.word!.toUpperCase()} `, s);
    expect(state).toMatchObject({ score: 1, card: 2, guesser: 0, phase: 'clue' });
    const text = announces(events).join('\n');
    expect(text).toContain('猜對了');
    expect(text).toContain(`答案是「${s.word}」`);
    expect(text).toContain('<@p1>「水果」');
  });

  it('跳過：丟掉這張牌', () => {
    const s = guessing();
    const { state } = run([{ type: 'skipGuess', user: 'p4' }], s);
    expect(state).toMatchObject({ score: 0, card: 2 });
    expect(state.deck).toHaveLength(s.deck.length - 1);
  });

  it('猜錯：這張和牌堆最上面一張都丟掉；牌堆空了改丟一張得分的牌', () => {
    const s = guessing();
    const { state, events } = guess('p4', '不是這個', s);
    expect(announces(events).join('\n')).toContain('猜錯');
    expect(state).toMatchObject({ score: 0, card: 2 });
    expect(state.deck).toHaveLength(s.deck.length - 2);
    const last = { ...s, deck: [], score: 3 };
    expect(guess('p4', '不是這個', last).state.score).toBe(2);
  });

  it('只有猜詞的人能猜或跳過；90 秒超時算跳過', () => {
    const s = guessing();
    expect(ephemeralTo(guess('p1', s.word!, s).events, 'p1')).toBeDefined();
    expect(ephemeralTo(run([{ type: 'skipGuess', user: 'p1' }], s).events, 'p1')).toBeDefined();
    const st = clues([['p1', 'a'], ['p2', 'b'], ['p3', 'c']], started(4).state);
    expect(run([{ type: 'timeout', id: lastTimer(st.events).id }], st.state).state).toMatchObject({ score: 0, card: 2 });
  });

  it('房主 next：給提示階段直接結束給提示，猜詞階段算跳過', () => {
    expect(run([{ type: 'skipStep', user: 'p1' }], started(4).state).state.phase).toBe('guess');
    expect(run([{ type: 'skipStep', user: 'p1' }], guessing()).state).toMatchObject({ card: 2, score: 0 });
    expect(ephemeralTo(run([{ type: 'skipStep', user: 'p2' }], guessing()).events, 'p2')).toBeDefined();
  });
});

describe('justone/rounds: 結束與評價', () => {
  const finish = (score: number) => run([{ type: 'skipGuess', user: 'p4' }], { ...guessing(), deck: [], score });

  it.each([
    [13, '完美'],
    [12, '驚人'],
    [11, '太厲害了'],
    [10, '很棒'],
    [9, '很棒'],
    [8, '不錯'],
    [7, '不錯'],
    [6, '還可以'],
    [4, '還可以'],
    [3, '再試一次'],
    [0, '再試一次'],
  ])('牌堆用完：%i 分「%s」', (score, rating) => {
    const { state, events } = finish(score);
    expect(state).toMatchObject({ phase: 'ended', score });
    expect(events.find((e) => e.type === 'result')).toEqual({ type: 'result', players: state.players.map((p) => p.id), winners: [], score });
    const text = announces(events).at(-1)!;
    expect(text).toContain(`${score} 分`);
    expect(text).toContain(rating);
  });

  it('貼出再來一局；上一局的玩家可以開新房間；取消的遊戲不能', () => {
    const { state, events } = finish(5);
    expect(events).toContainEqual(expect.objectContaining({ type: 'prompt', kind: 'rematch' }));
    expect(run([{ type: 'rematch', user: 'p2', channel: 'C1' }], state).state).toMatchObject({ phase: 'lobby', host: 'p2' });
    expect(ephemeralTo(run([{ type: 'rematch', user: 'X', channel: 'C1' }], state).events, 'X')).toBeDefined();
    const cancelled = run([{ type: 'cancel', user: 'p1' }], started(4).state).state;
    expect(run([{ type: 'rematch', user: 'p2', channel: 'C1' }], cancelled).events).toEqual([]);
  });
});

// rng 固定時不洗牌：牌堆是英文詞庫前 13 個，3 人局由 p3 先猜
describe('justone/i18n: 英文版', () => {
  const enStarted = () =>
    run([
      { type: 'new', user: 'p1', channel: 'C1', lang: 'en' },
      { type: 'join', user: 'p2' },
      { type: 'join', user: 'p3' },
      { type: 'start', user: 'p1' },
    ]);

  it('開局公告、回合公告和私訊是英文，題目從英文詞庫抽', () => {
    const { state, events } = enStarted();
    expect(state.word).toBe(CODENAMES_WORDS_BY_LANG.en[0]);
    const text = announces(events).join('\n');
    expect(text).toContain('💡 Just One begins!');
    expect(text).toContain('🃏 Card 1: <@p3> is guessing');
    expect(dmTo(events, 'p1')!.text).toContain(`"${state.word}"`);
  });

  it('提示、跳過按鈕、猜詞結果是英文；重複的提示和猜詞不分大小寫、忽略前後空白', () => {
    const s = enStarted().state;
    const clued = run([{ type: 'clue', user: 'p1', word: 'stripes' }, { type: 'clue', user: 'p2', word: ' Stripes ' }], s);
    expect(announces(clued.events).join('\n')).toContain('No clues left 😱');
    expect(prompt(clued.events)!.options).toEqual([{ value: 'guess', label: '💬 Guess' }, { value: 'skip', label: 'Skip' }]);
    expect(prompt(enStarted().events)!.options).toEqual([{ value: 'clue', label: '✏️ Give a clue' }]);
    const right = run([{ type: 'guess', user: 'p3', word: ` ${s.word!.toUpperCase()} ` }], clued.state);
    expect(announces(right.events).join('\n')).toContain(`🎉 Correct! The word was "${s.word}"`);
  });

  it('錯誤訊息是英文', () => {
    const lobby = run([{ type: 'new', user: 'p1', channel: 'C1', lang: 'en' }]).state;
    expect(ephemeralTo(run([{ type: 'addBot', user: 'p1', count: 1 }], lobby).events, 'p1')).toMatchObject({ text: "Just One doesn't support bots." });
  });

  it('GameDef 有英文名稱和英文說明', () => {
    expect(justOne.locales.en).toMatchObject({ name: 'Just One', players: '3-7 players' });
    expect(justOne.locales.en.help).toContain('*Just One commands*');
  });
});
