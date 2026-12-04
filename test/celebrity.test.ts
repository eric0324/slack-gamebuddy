import { describe, expect, it } from 'vitest';
import { applyCelebrity, type CelebrityAction, type CelebrityState } from '../src/celebrity.js';
import { CELEBRITY_QUESTIONS, TAIWANESE_CELEBRITY_QUESTIONS } from '../src/celebrityQuestions.js';

const rng = () => 0.99999;

describe('看圖猜名人', () => {
  it('200 位名人中有 120 位台灣名人，每張照片有作者、來源和授權', () => {
    expect(CELEBRITY_QUESTIONS).toHaveLength(200);
    expect(TAIWANESE_CELEBRITY_QUESTIONS).toHaveLength(120);
    expect(CELEBRITY_QUESTIONS).toEqual(expect.arrayContaining(TAIWANESE_CELEBRITY_QUESTIONS));
    expect(new Set(CELEBRITY_QUESTIONS.map((q) => q.wikidataId)).size).toBe(200);
    expect(new Set(CELEBRITY_QUESTIONS.map((q) => q.photo.url)).size).toBe(200);
    for (const { wikidataId, name, aliases, photo } of CELEBRITY_QUESTIONS) {
      expect(wikidataId).toMatch(/^Q\d+$/);
      expect(name.en).toBeTruthy();
      expect(name['zh-TW']).toBeTruthy();
      expect([name.en, name['zh-TW'], ...aliases].join(' ')).not.toMatch(/[·‧・]/);
      expect(new URL(photo.url).hostname).toMatch(/^(thumb|upload)\.wikimedia\.org$/);
      expect(photo.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(photo.author).toBeTruthy();
      expect(photo.license).toBeTruthy();
      expect(photo.licenseUrl).toMatch(/^https:\/\//);
    }
  });

  it('揭曉姓名時省略間隔點，兩種寫法都能得分', () => {
    const { state: lobby } = applyCelebrity(undefined, { type: 'new', user: 'U1', channel: 'C1' }, rng);
    const { state: joined } = applyCelebrity(lobby, { type: 'join', user: 'U2' }, rng);
    const { state: started } = applyCelebrity(joined, { type: 'start', user: 'U1', rounds: 1 }, rng);
    const question = CELEBRITY_QUESTIONS.findIndex((q) => q.wikidataId === 'Q2831');
    const { state: first } = applyCelebrity({ ...started, questions: [question] }, { type: 'answer', user: 'U1', text: '麥可·傑克森' }, rng);
    const result = applyCelebrity(first, { type: 'answer', user: 'U2', text: '麥可傑克森' }, rng);

    expect(result.state.players.map((player) => player.score)).toEqual([1, 1]);
    expect(result.events).toContainEqual(expect.objectContaining({
      type: 'prompt', text: expect.stringContaining('*麥可傑克森 (Michael Jackson)*'),
    }));
  });

  it('題庫模式會跑完 200 題而且不重複，單人成績不寫入排行榜', () => {
    let state: CelebrityState | undefined;
    const act = (action: CelebrityAction) => {
      const result = applyCelebrity(state, action, rng);
      state = result.state;
      return result;
    };
    const timeout = () => act({ type: 'timeout', id: state!.timers.phase! });
    act({ type: 'new', user: 'U1', channel: 'C1' });
    expect(act({ type: 'start', user: 'U1', rounds: 201 }).state.phase).toBe('lobby');
    act({ type: 'start', user: 'U1', rounds: 200 });

    const seen = new Set<number>();
    for (let round = 1; round <= 200; round++) {
      expect(state).toMatchObject({ phase: 'question', round });
      seen.add(state!.questions[round - 1]);
      const result = timeout();
      expect(result.state.phase).toBe('reveal');
      expect(result.events).toContainEqual(expect.objectContaining({ type: 'prompt', options: [] }));
      const next = timeout();
      if (round === 200) {
        expect(next.state.phase).toBe('ended');
        expect(next.events.some((e) => e.type === 'result')).toBe(false);
        expect(next.events).toContainEqual({ type: 'announce', text: '🏁 遊戲結束，200 題中你答對了 0 題。' });
      }
    }
    expect(seen.size).toBe(200);
  });
});
