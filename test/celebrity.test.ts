import { describe, expect, it } from 'vitest';
import { applyCelebrity, type CelebrityAction, type CelebrityState } from '../src/celebrity.js';
import { CELEBRITY_QUESTIONS, TAIWANESE_CELEBRITY_QUESTIONS } from '../src/celebrityQuestions.js';
import { isCelebrityPhotoUrl } from '../src/celebrityPhoto.js';

const rng = () => 0.99999;

function multiplayer() {
  const { state: lobby } = applyCelebrity(undefined, { type: 'new', user: 'U1', channel: 'C1' }, rng);
  const { state: joined } = applyCelebrity(lobby, { type: 'join', user: 'U2' }, rng);
  const { state: preparing } = applyCelebrity(joined, { type: 'start', user: 'U1' }, rng);
  return publishQuestion(preparing).state;
}

const publishQuestion = (state: CelebrityState) => applyCelebrity(state, { type: 'questionPublished', roundId: state.roundId }, rng);
const timeout = (state: CelebrityState) => applyCelebrity(state, { type: 'timeout', id: state.timers.phase! }, rng);

describe('看圖猜名人', () => {
  it('200 位名人中有 120 位台灣名人，每題有匿名題圖網址與 Commons 署名', () => {
    expect(CELEBRITY_QUESTIONS).toHaveLength(200);
    expect(TAIWANESE_CELEBRITY_QUESTIONS).toHaveLength(120);
    expect(CELEBRITY_QUESTIONS).toEqual(expect.arrayContaining(TAIWANESE_CELEBRITY_QUESTIONS));
    expect(new Set(CELEBRITY_QUESTIONS.map((q) => q.wikidataId)).size).toBe(200);
    expect(new Set(CELEBRITY_QUESTIONS.map((q) => q.photo.url)).size).toBe(200);
    expect(new Set(CELEBRITY_QUESTIONS.map((q) => q.photo.imageUrl)).size).toBe(200);
    for (const { wikidataId, name, aliases, photo } of CELEBRITY_QUESTIONS) {
      expect(wikidataId).toMatch(/^Q\d+$/);
      expect(name.en).toBeTruthy();
      expect(name['zh-TW']).toBeTruthy();
      expect([name.en, name['zh-TW'], ...aliases].join(' ')).not.toMatch(/[·‧・]/);
      expect(new URL(photo.url).hostname).toMatch(/^(thumb|upload)\.wikimedia\.org$/);
      expect(isCelebrityPhotoUrl(photo.imageUrl)).toBe(true);
      expect(photo.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(photo.author).toBeTruthy();
      expect(photo.license).toBeTruthy();
      expect(photo.licenseUrl).toMatch(/^https:\/\//);
    }
  });

  it('揭曉姓名時省略間隔點，兩種寫法都能得分', () => {
    const started = multiplayer();
    const question = CELEBRITY_QUESTIONS.findIndex((q) => q.wikidataId === 'Q2831');
    const { state: first } = applyCelebrity({ ...started, questions: [question] }, { type: 'answer', user: 'U1', text: '麥可·傑克森' }, rng);
    const result = applyCelebrity(first, { type: 'answer', user: 'U2', text: '麥可傑克森' }, rng);

    expect(result.state.players.map((player) => player.score)).toEqual([1, 1]);
    expect(result.events).toContainEqual(expect.objectContaining({
      type: 'prompt', text: expect.stringContaining('*麥可傑克森 (Michael Jackson)*'),
    }));
  });

  it('拒絕局外人與重複作答，保留玩家交的第一個答案', () => {
    const started = multiplayer();
    const outsider = applyCelebrity(started, { type: 'answer', user: 'U3', text: 'Taylor Swift' }, rng);
    expect(outsider.state).toBe(started);
    expect(outsider.events).toEqual([{ type: 'ephemeral', to: 'U3', text: '你沒有加入這局遊戲。' }]);

    const first = applyCelebrity(started, { type: 'answer', user: 'U1', text: 'Taylor Swift' }, rng);
    const retry = applyCelebrity(first.state, { type: 'answer', user: 'U1', text: 'Lady Gaga' }, rng);
    expect(retry.state).toBe(first.state);
    expect(retry.state.guesses).toEqual([{ user: 'U1', correct: true }]);
    expect(retry.events).toEqual([{ type: 'ephemeral', to: 'U1', text: '你已經交過這題的答案了。' }]);
  });

  it('時間到後拒絕作答，只為已交的正確答案計分', () => {
    const first = applyCelebrity(multiplayer(), { type: 'answer', user: 'U1', text: 'Taylor Swift' }, rng);
    const reveal = timeout(first.state);
    expect(reveal.state.phase).toBe('reveal');
    expect(reveal.state.players.map((player) => player.score)).toEqual([1, 0]);
    const late = applyCelebrity(reveal.state, { type: 'answer', user: 'U2', text: 'Taylor Swift' }, rng);
    expect(late.state).toBe(reveal.state);
    expect(late.events).toEqual([{ type: 'ephemeral', to: 'U2', text: '這題已停止收答案。' }]);
  });

  it.each([
    { label: '最高分單獨獲勝', answers: ['Taylor Swift', 'Lady Gaga'], scores: [1, 0], winners: ['U1'] },
    { label: '最高分同分並列', answers: ['Taylor Swift', '泰勒絲'], scores: [1, 1], winners: ['U1', 'U2'] },
    { label: '全員 0 分時無人獲勝', answers: ['Lady Gaga', 'Beyoncé'], scores: [0, 0], winners: [] },
  ])('結算多人對局時 $label', ({ answers, scores, winners }) => {
    const first = applyCelebrity(multiplayer(), { type: 'answer', user: 'U1', text: answers[0] }, rng);
    const reveal = applyCelebrity(first.state, { type: 'answer', user: 'U2', text: answers[1] }, rng);
    expect(reveal.state.phase).toBe('reveal');
    expect(reveal.state.players.map((player) => player.score)).toEqual(scores);
    let lastReveal = reveal.state;
    for (let round = 2; round <= 10; round++) {
      const nextQuestion = timeout(lastReveal);
      expect(nextQuestion.state).toMatchObject({ phase: 'preparing', round });
      lastReveal = timeout(publishQuestion(nextQuestion.state).state).state;
    }
    const end = timeout(lastReveal);
    expect(end.state.phase).toBe('ended');
    expect(end.events).toContainEqual({ type: 'result', players: ['U1', 'U2'], winners });
  });

  it('只有房主可以取消，作答中取消會揭曉來源並停止計時', () => {
    const started = multiplayer();
    const rejected = applyCelebrity(started, { type: 'cancel', user: 'U2' }, rng);
    expect(rejected.state).toBe(started);
    expect(rejected.events).toEqual([{ type: 'ephemeral', to: 'U2', text: '只有房主可以取消遊戲。' }]);

    const cancelled = applyCelebrity(started, { type: 'cancel', user: 'U1' }, rng);
    expect(cancelled.state).toMatchObject({ phase: 'ended', finished: false, round: 1, timers: {} });
    const question = CELEBRITY_QUESTIONS[started.questions[0]];
    expect(cancelled.events).toContainEqual(expect.objectContaining({
      type: 'prompt', text: expect.stringContaining(question.photo.source), options: [],
    }));
    expect(cancelled.events).toContainEqual(expect.objectContaining({
      type: 'prompt', text: expect.stringContaining(question.name['zh-TW']),
    }));
    expect(cancelled.events.some((event) => event.type === 'result' || event.type === 'startTimer')).toBe(false);
    expect(applyCelebrity(cancelled.state, { type: 'timeout', id: started.timers.phase! }, rng).events).toEqual([]);
  });

  it('每局出 10 道不同題目，單人成績不寫入排行榜', () => {
    let state: CelebrityState | undefined;
    const act = (action: CelebrityAction) => {
      const result = applyCelebrity(state, action, rng);
      state = result.state;
      return result;
    };
    const timeout = () => act({ type: 'timeout', id: state!.timers.phase! });
    act({ type: 'new', user: 'U1', channel: 'C1' });
    const started = act({ type: 'start', user: 'U1' });
    expect(started.state.questions).toHaveLength(10);

    const seen = new Set<number>();
    for (let round = 1; round <= 10; round++) {
      expect(state).toMatchObject({ phase: 'preparing', round, timers: {} });
      const published = act({ type: 'questionPublished', roundId: state!.roundId });
      expect(published.events).toContainEqual(expect.objectContaining({ type: 'startTimer', ms: 25_000 }));
      expect(published.state.phase).toBe('question');
      seen.add(state!.questions[round - 1]);
      const result = timeout();
      expect(result.state.phase).toBe('reveal');
      expect(result.events).toContainEqual(expect.objectContaining({ type: 'prompt', options: [] }));
      const next = timeout();
      if (round === 10) {
        expect(next.state.phase).toBe('ended');
        expect(next.events.some((e) => e.type === 'result')).toBe(false);
        expect(next.events).toContainEqual({ type: 'announce', text: '🏁 遊戲結束，10 題中你答對了 0 題。' });
      }
    }
    expect(seen.size).toBe(10);
  });
});
