/**
 * A creature that comes back while you are attacked (the owner, 2026-12-28: he used his priority to sacrifice a face-down
 * creature that comes back face up, tried to block with it, and read "Blocks are declared. Next: combat damage."). Before the
 * blockers step begins the engine asks for blocks, that creature among them (509.1a). When nothing of yours can block, no
 * blocks will be asked, and the stop says so instead of "pass to choose your blocks". What the phone attacked says, from its
 * own view of a table with the real engine; council records for High Market and Yarus.
 */
jest.mock('@/services/auth', () => ({ getAuth: async () => ({ userId: 'u1' }) }));

import { hintWords } from '@/components/table/actionWords';
import { tableEvent } from '@/components/table/eventWords';
import { laneNote, laneWords } from '@/components/table/laneWords';
import { stageModel } from '@/components/table/stageModel';
import { swapSeats } from '@/game/view';
import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { blocksToCome, swapSnapshotSeats, type RulesSnapshot } from '@/rules/engine/live';
import i18n from '@/services/i18n';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const YARUS = 'Yarus, Roar of the Old Gods', MARKET = 'High Market';
const CARDS: Record<string, Spec> = {
  [MARKET]: ['Land', null], [YARUS]: ['Legendary Creature — Centaur Druid', '{2}{R}{G}', ['4', '4']],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''], Ox: ['Creature — Ox', '{1}{G}', ['2', '4'], ''],
};
const NO_PICK = { ask: null, active: false, pairs: new Map(), sent: false, follows: null } as never;
afterEach(async () => { await i18n.changeLanguage('en'); });

/** Gabo (seat 0) attacks Ana with the Ox and Ana is stopped in the attackers step; `solo`: Gabo's seat is the computer's. */
function attacked(solo: boolean, tapped: boolean) {
  const g = new JudgeTable(CARDS, [{ battlefield: ['Ox'], hand: ['Forest'] }, { battlefield: [MARKET, YARUS, 'Bear'], hand: ['Forest'] }]);
  const bear = g.field(1, 'Bear');
  g.manual(1, [{ type: 'flip', seat: 1, iid: bear, faceDown: true }, ...(tapped ? [{ type: 'tap' as const, seat: 1, iids: [bear, g.field(1, YARUS)], tapped: true }] : [])]);
  g.act(0, { kind: 'pass_level', seat: 0, level: solo ? 'computer' : 'targeted' });
  for (let i = 0; i < 8 && g.t.step !== 'declare_attackers'; i++) {
    if (g.question) g.answer([g.field(0, 'Ox')]); else g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  }
  expect([g.t.step, g.snap.stack.priority]).toEqual(['declare_attackers', 1]);
  const phone = () => {
    const snap = swapSnapshotSeats(g.view(1).rules as unknown as RulesSnapshot, 1, 0);
    const state = { ...swapSeats(g.view(1) as TableState, 1, 0), rules: snap as unknown as TableState['rules'] };
    const rules = { snap, act: jest.fn(), showPeek: jest.fn(), showPrompt: jest.fn(), abilitiesOf: () => [], catalog: g.catalog } as unknown as RulesControls;
    const m = stageModel(state, snap, { pick: NO_PICK, damage: () => 2 });
    return { line: tableEvent(state, rules)!.detail, lane: laneWords(state, snap, m, () => blocksToCome(state, g.catalog.behaviourOf, 0)).does, note: laneNote(state, m) };
  };
  const pass = () => { for (let i = 0; i < 8 && !g.snap.pending && g.t.step === 'declare_attackers'; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); };
  const market = () => {
    g.act(1, { kind: 'activate', seat: 1, iid: g.field(1, MARKET), index: 1 }).answer([bear]);
    for (let i = 0; i < 8 && g.snap.stack.items.length; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
  };
  return { g, bear, phone, pass, market };
}

describe.each([['against the computer', true], ['at a table', false]])('%s', (_n, solo) => {
  it('priority used in the attackers step: blocks are asked all the same, the creature that came back among them, and it blocks', () => {
    const { g, bear, market, pass } = attacked(solo, false);
    market();
    expect(g.t.cards[bear].faceDown).toBeFalsy();
    pass();
    expect(g.question).toMatchObject({ kind: 'choose_objects', seat: 1, text: expect.stringMatching(/block with which creatures/) });
    expect((g.question as { among: string[] }).among).toContain(bear);
    g.answer([bear]);
    expect(g.t.players[1].life).toBe(41);
    expect(g.find(1, 'Bear', 'graveyard')).toEqual([bear]);
  });

  it('nothing of yours can block: the stop says so, and once one comes back it says it is the last moment before blocks', async () => {
    const { g, bear, phone, market, pass } = attacked(solo, true);
    expect(phone().line).toMatch(/^Nothing of yours can block now\. Last moment to act before blocks\. · /);
    expect(phone().lane).toBe('Nothing of yours can block now. Pass: no blocks');
    await i18n.changeLanguage('es');
    expect(phone().line).toMatch(/^Nada tuyo puede bloquear\. Último momento antes de los bloqueos\. · /);
    await i18n.changeLanguage('en');
    g.act(1, { kind: 'hold', seat: 1, on: true, mode: 'all' });
    market();
    if (g.snap.stack.priority === 0) g.act(0, { kind: 'pass', seat: 0 });
    expect([g.t.step, g.snap.stack.priority, g.snap.pending]).toEqual(['declare_attackers', 1, undefined]);
    expect(phone().line).toMatch(/^Last moment to act before blocks, or pass\. · /);
    pass();
    expect((g.question as { among: string[] }).among).toEqual([bear]);
  });

  it('back only in the blockers step: too late to block, and dragging it says when blocks were declared', () => {
    const { g, bear, phone, market } = attacked(solo, true);
    g.act(1, { kind: 'pass', seat: 1 });
    if (g.snap.stack.priority === 0 && g.t.step === 'declare_blockers') g.act(0, { kind: 'pass', seat: 0 });
    expect([g.t.step, g.snap.stack.priority, g.snap.pending]).toEqual(['declare_blockers', 1, undefined]);
    g.act(1, { kind: 'hold', seat: 1, on: true, mode: 'all' });
    market();
    expect(g.t.step).toBe('declare_blockers');
    expect(g.t.cards[bear]).toMatchObject({ tapped: false });
    expect(phone().note).toEqual({ why: 'Blocks were declared as this step began.', next: 'Next: combat damage.' });
  });
});

/**
 * Acting while the declaration itself is being asked: nobody has priority then (508.1, 509.1). A mana row or an ability is refused with
 * what to do; a move by hand happens, and what it triggers resolves before the question is asked again (117.5, 603.3). It used
 * to stand over the stack: "Finish the stack first" to every answer, "Answer the question first" to every pass.
 */
describe.each([['against the computer', true], ['at a table', false]])('the question is open, %s', (_n, solo) => {
  const open = () => { const x = attacked(solo, false); x.pass(); expect(x.g.question).toMatchObject({ seat: 1, text: expect.stringMatching(/block with/) }); return x; };

  it.each([['its mana', 0], ['its ability', 1]])('High Market, %s: refused, told what to do, and still asked', async (_w, index) => {
    const { g, bear } = open();
    const r = g.refusal(1, { kind: 'activate', seat: 1, iid: g.field(1, MARKET), index });
    expect(hintWords(r!)).toBe('Choose your blocks first, or none. You can act again right after.');
    await i18n.changeLanguage('es');
    expect(hintWords(r!)).toBe('Primero elige tus bloqueos, o ninguno. Enseguida puedes volver a actuar.');
    expect((g.question as { among: string[] }).among).toContain(bear);
  });

  it.each([['sacrificed', { sacrifice: true as const }], ['moved to the graveyard', {}]])('the face-down creature %s by hand: it comes back first, then blocks are asked with it', (_w, extra) => {
    const { g, bear, pass } = open();
    g.manual(1, [{ type: 'move', seat: 1, iids: [bear], to: 'graveyard', ...extra }]);
    for (let i = 0; i < 8 && g.snap.stack.items.length; i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! });
    expect([g.t.step, g.t.cards[bear].faceDown ?? false, g.t.players[1].zones.battlefield.includes(bear)]).toEqual(['declare_attackers', false, true]);
    pass();
    expect((g.question as { among: string[] }).among).toContain(bear);
    g.answer([bear]);
    expect(g.t.players[1].life).toBe(40);
  });

  it('sacrificed by hand, then undone: it is back, and offered again', () => {
    const { g, bear } = open();
    const before = JSON.stringify([g.question, g.t.players[1].zones.battlefield, g.t.cards[bear]]);
    g.manual(1, [{ type: 'move', seat: 1, iids: [bear], to: 'graveyard', sacrifice: true }]);
    expect(g.t.players[1].zones.battlefield).not.toContain(bear);
    expect([...g.engine.handle(1, { kind: 'undo' }).messages.values()].some((m) => m.t === 'reject')).toBe(false);
    expect(JSON.stringify([g.question, g.t.players[1].zones.battlefield, g.t.cards[bear]])).toBe(before);
    g.answer([bear]);
    expect(g.t.step).not.toBe('declare_attackers');
  });

  it('a creature that just leaves by hand: asked again without it', () => {
    const { g, bear } = open();
    g.manual(1, [{ type: 'move', seat: 1, iids: [bear], to: 'exile' }]);
    expect((g.question as { among: string[] }).among).toEqual([g.field(1, YARUS)]);
  });
});

it('your own attackers question: the same, refused with what to do, and asked again after what a move by hand triggers', () => {
  const g = new JudgeTable(CARDS, [{ battlefield: [MARKET, YARUS, 'Bear'], hand: ['Forest'] }, { battlefield: ['Ox'], hand: ['Forest'] }]);
  const bear = g.field(0, 'Bear');
  g.manual(0, [{ type: 'flip', seat: 0, iid: bear, faceDown: true }]);
  const on = () => { for (let i = 0; i < 12 && !(g.question && / attack /.test(g.question.text)); i++) g.act(g.snap.stack.priority!, { kind: 'pass', seat: g.snap.stack.priority! }); };
  on();
  expect(hintWords(g.refusal(0, { kind: 'activate', seat: 0, iid: g.field(0, MARKET), index: 1 })!)).toBe('Choose your attackers first, or attack with nobody. You can respond after.');
  g.manual(0, [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard' }]);
  on();
  expect(g.t.step).toBe('beginning_of_combat');
  expect(g.t.players[0].zones.battlefield).toContain(bear);
  // Yarus gives his creatures haste: the one that came back may attack.
  expect((g.question as { among: string[] }).among).toContain(bear);
});
