import { describe, expect, it } from 'vitest';
import { applyColorDuel, type ColorDuelAction, type ColorDuelState } from '../src/colorduel.js';

const rng = () => 0;

function setup() {
  let state = applyColorDuel(undefined, { type: 'new', user: 'U1', channel: 'C1' }, rng).state;
  const act = (action: ColorDuelAction) => {
    const result = applyColorDuel(state, action, rng);
    state = result.state;
    return result;
  };
  const set = (user: string, text = '0 1 4 6 7', seq?: number) => act({ type: 'set', user, text, seq });
  const pick = (user: string, slot: number, seq = state.seq) => act({ type: 'pick', user, slot, seq });
  return { act, set, pick, get state(): ColorDuelState { return state; } };
}

function start() {
  const s = setup();
  s.act({ type: 'join', user: 'U2' });
  s.act({ type: 'start', user: 'U1' });
  return s;
}

describe('色階對決', () => {
  it('只有房主可以用兩位真人開局', () => {
    const s = setup();
    expect(s.act({ type: 'start', user: 'U1' }).state.phase).toBe('lobby');
    s.act({ type: 'addBot', user: 'U1', count: 1 });
    expect(s.state.players).toHaveLength(1);
    s.act({ type: 'join', user: 'U2' });
    s.act({ type: 'join', user: 'U3' });
    expect(s.act({ type: 'start', user: 'U2' }).state.phase).toBe('lobby');
    expect(s.act({ type: 'start', user: 'U1' }).state.phase).toBe('setup');
  });

  it('開局前只有房主能取消，開始配置後另一位玩家也可以取消', () => {
    const lobby = setup();
    lobby.act({ type: 'join', user: 'U2' });
    expect(lobby.act({ type: 'cancel', user: 'U2' }).events).toEqual([
      { type: 'ephemeral', to: 'U2', text: '只有房主可以取消遊戲。' },
    ]);
    expect(lobby.act({ type: 'cancel', user: 'U1' }).events[0]).toMatchObject({ type: 'lobby', open: false });
    expect(lobby.state.phase).toBe('ended');

    const s = start();
    expect(s.act({ type: 'cancel', user: 'U2' }).state).toMatchObject({ phase: 'ended', finished: false });
  });

  it.each(['0 1 2 3', '0 1 2 3 4 5', '0 0 0 1 2', '1 2 4 6 7', '0 1 2 3 8', '0 1 2 3 -1', '0 1 2 3 3.5', '0 1 2 3 4x'])('拒絕無效配置 %s，仍可以重試', (text) => {
    const s = start();
    const initial = s.state;
    expect(s.set('U1', text).state).toBe(initial);
    expect(s.set('U1', '7,6、4 1 0').state.players[0].hand).toEqual([0, 1, 4, 6, 7]);
  });

  it('配置鎖定且只讓玩家本人看見，兩人配置完才亮出第一個先手', () => {
    const s = start();
    expect(s.set('U3').state).toBe(s.state);
    expect(s.set('U1', '0 1 4 6 7', s.state.seq - 1).state.players[0].hand).toEqual([]);
    const first = s.set('U1');
    expect(first.events).toContainEqual(expect.objectContaining({ type: 'ephemeral', to: 'U1', text: expect.stringContaining('🔵 7') }));
    expect(first.events.filter((event) => event.type === 'announce').map((event) => event.text)).toEqual(['<@U1> 已完成配置。']);
    expect(s.set('U1', '0 0 1 2 3').state).toBe(first.state);
    expect(s.set('U2').state.phase).toBe('lead');
    expect(s.state.leader).toBe(0);
  });

  it('先手亮色時隱藏數字與位置，後手選定才翻牌並交換先手', () => {
    const s = start();
    s.set('U1');
    s.set('U2');
    const firstSeq = s.state.seq;
    const lead = s.pick('U1', 4);
    expect(lead.events.filter((event) => event.type === 'announce').map((event) => event.text)).toEqual(['<@U1> 亮出 🔵。輪到 <@U2> 出牌。']);
    expect(s.pick('U2', 0, firstSeq).state).toBe(lead.state);
    expect(s.pick('U1', 1).state).toBe(lead.state);
    expect(s.pick('U3', 0).state).toBe(lead.state);
    const reply = s.pick('U2', 0);
    expect(reply.events.map((event) => 'text' in event ? event.text : '').join('\n')).toContain('<@U1> 🔵 7 vs <@U2> 🔵 0');
    expect(s.state.players.map((p) => p.score)).toEqual([1, 0]);
    expect(s.state.leader).toBe(1);
    expect(s.pick('U2', 0).state).toBe(reply.state);
  });

  it.each([
    { opponent: '0 1 4 6 7', winners: [] },
    { opponent: '0 0 1 4 6', winners: ['U1'] },
  ])('五回合才結束並計入戰績（勝者 $winners）', ({ opponent, winners }) => {
    const s = start();
    s.set('U1');
    s.set('U2', opponent);
    for (let i = 0; i < 5; i++) {
      const current = i % 2 ? ['U2', 'U1'] : ['U1', 'U2'];
      s.pick(current[0], i);
      const result = s.pick(current[1], i);
      if (i < 4) expect(result.events.some((event) => event.type === 'result')).toBe(false);
      else expect(result.events).toContainEqual({ type: 'result', players: ['U1', 'U2'], winners });
    }
    expect(s.state.phase).toBe('ended');
  });
});
