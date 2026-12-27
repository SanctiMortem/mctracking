/**
 * The second audit of the coverage batch (gate 1): nine faults an independent reader found in replaced draws, miracle,
 * battles, card names and the computer's play, each with the scene that showed it.
 */
import { askedFirst } from '../../../rules/stack/ask';
import { Scene, eagerAnswer } from '../../../rules/scripts/judge-sim/scene';
import { AiPlayer } from '../../../rules/ai/player';
import * as driver from '../../../rules/ai/driver';
import { apply } from '../../../game/core';
import { viewFor } from '../../../game/view';
import type { CardDef } from '../../../game/types';
import type { CardBehaviour } from '../../../rules/behaviour/types';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(120000);

const PAVEL = 'Pavel Chekov, First Posting', FATE = 'Redress Fate', SIEGE = 'Invasion of Gobakhan // Lightshield Array';
const made = (name: string, typeLine: string, oracleText = '', more: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...more }) as unknown as CardDef;
const rec = (name: string, ...effects: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities: [{ kind: 'spell', effects }] }] }) as unknown as CardBehaviour;
const extra = [
  made('Lab Three', 'Instant', 'Draw three cards.'), made('Lab Loot', 'Instant', 'Draw two cards, then discard a card.'),
  made('Lab Name', 'Instant'), made('Lab Hunt', 'Instant'), made('White Field', 'Land', '{T}: Add {W}.', { manaCost: '' }), made('Cold Field', 'Snow Land', '{T}: Add {G}.', { manaCost: '' }),
];
const NAME = { kind: 'choose', who: 'you', choice: 'card_name' };
const behaviours: Record<string, CardBehaviour> = {
  'Lab Name': rec('Lab Name', NAME, { kind: 'reveal_until', who: 'you', until: { quantifier: 'a', noun: 'card', ofChosen: 'name' }, to: 'hand', rest: 'exile' }),
  'Lab Hunt': rec('Lab Hunt', NAME, { kind: 'search_player', who: 'you', of: 'target_opponent', zones: ['graveyard', 'hand', 'library'], what: { quantifier: 'any_number', noun: 'card' }, chosenName: true, upTo: 4, to: 'exile' }),
};
type Seat = ConstructorParameters<typeof Scene>[0][number];
const scene = (seats: Seat[], step = 'main1') => {
  const s = new Scene(seats.map((x) => ({ library: Array(8).fill('Island'), ...x })), { extra, behaviours } as never);
  s.setup({ type: 'step', seat: 0, step } as never);
  s.start();
  return s;
};
const option = (q: Question, start: string): Answer => (q as { options: string[] }).options.findIndex((o) => o.startsWith(start));
const names = (s: Scene, zone: 'hand' | 'graveyard' | 'battlefield' | 'exile' | 'library', seat = 0) => s.t.players[seat].zones[zone].map((x) => s.name(x)).sort();

describe('draws replaced one by one (121.2, 614.11a)', () => {
  const library = ['Lab Bear', 'Forest', 'Lab Dragon', 'Swamp', 'Island'];
  it('each question says what was drawn so far, to that player only', () => {
    const s = scene([{ battlefield: [PAVEL], hand: ['Lab Three'], library }, {}]);
    s.cast('Lab Three');
    const said: (string[] | undefined)[] = [], steps = ['Draw a card', 'Reveal until a land', 'Draw a card'];
    s.drain('d', (q) => {
      if (!q.ask?.key.startsWith('drawInstead')) return eagerAnswer(q);
      said.push(q.drawn);
      if (said.length === 2) expect(JSON.stringify(viewFor(s.t, 1).rules)).not.toContain('Lab Bear');
      return option(q, steps.shift()!);
    });
    expect(said).toEqual([undefined, ['Lab Bear'], ['Lab Bear', 'Forest']]);
  });
  it('in the draw step too, for the draws of one event', () => {
    const s = scene([{ battlefield: [PAVEL], library }, {}], 'upkeep');
    s.act({ kind: 'advance', seat: 0, until: 'draw' });
    expect(s.question?.ask?.key).toBe('drawInstead');
    expect(s.question?.drawn).toBeUndefined();
  });
  it('the cards put on the bottom at random stay where they were through the later questions (608.2c)', () => {
    // (A random source that never repeats itself, as on a phone.)
    let n = 0;
    const rng = () => { n = (n * 7 + 3) % 101; return n / 101; };
    for (let k = 0; k < 6; k++) {
      const s = new Scene([{ battlefield: [PAVEL], hand: ['Lab Loot'], library: ['Lab Bear', 'Lab Dragon', 'Lab Elf', 'Lab Relic', 'Lab Bolt', 'Forest'] }, {}], { extra, behaviours, rng } as never);
      s.start();
      s.cast('Lab Loot');
      const steps = ['Reveal until a land', 'Reveal until a nonland'];
      let shed = '';
      s.drain('d', (q) => {
        if (q.ask?.key.startsWith('drawInstead')) return option(q, steps.shift()!);
        if (q.kind !== 'choose_objects') return eagerAnswer(q);
        const nonland = q.among.find((x) => s.name(x) !== 'Forest')!;
        shed = s.name(nonland);
        return [nonland];
      });
      expect(names(s, 'hand')).toEqual(['Forest']);
      expect(names(s, 'graveyard')).toEqual([shed, 'Lab Loot'].sort());
    }
  });
});

describe('miracle in your own draw step (702.94a)', () => {
  it('asked before the table shows the lands untapped: the question says they are, and the computer counts them', () => {
    const s = scene([{ battlefield: Array(4).fill('White Field'), library: [FATE, 'Island', 'Island'] }, {}], 'main2');
    s.setup({ type: 'tap', seat: 0, iids: s.t.players[0].zones.battlefield, tapped: true } as never);
    for (let i = 0; i < 40 && !s.question; i++) { const w = s.snap!.stack.priority; if (w === null || !s.act({ kind: 'pass', seat: w })) s.act({ kind: 'advance', seat: s.t.activeSeat, until: 'next_turn' }); if (s.t.turn > 6) break; }
    const q = s.question!;
    expect(q.ask?.key).toBe('miracleReveal');
    const tapped = s.t.players[0].zones.battlefield.filter((x) => s.t.cards[x].tapped);
    expect(tapped.length ? q.untapped : tapped).toEqual(tapped);
    expect(tapped).toHaveLength(4);
    const ai = new AiPlayer(0, s.behaviourOf, { rng: { next: () => 0.5 } as never });
    expect(ai.decide(viewFor(s.t, 0))).toMatchObject({ kind: 'answer', answer: [expect.any(String)] });
    // The others: a choice, nothing about a card (400.2).
    expect(s.snap!.pending!.text).toMatch(/: a choice$/);
  });
  it('a miracle not paid for is said in plain words', () => {
    const s = scene([{ battlefield: [], library: [FATE, 'Island', 'Island'] }, {}], 'upkeep');
    s.act({ kind: 'advance', seat: 0, until: 'draw' });
    s.drain('m', (q) => (q.kind === 'may' || q.kind === 'pay' ? false : eagerAnswer(q)));
    expect(s.notes.join('\n')).not.toMatch(/Redress Fate for Redress Fate/);
  });
});

describe('choosing a card name (201.4, 400.2)', () => {
  const start = () => scene([{ hand: ['Lab Name'], library: ['Lab Bear', 'Lab Elf', 'Forest'] }, { hand: ['Lab Dragon'], graveyard: ['Lab Relic'], library: ['Lab Bolt'] }]);
  it('the list holds your own cards and the ones face up, not what an opponent hides', () => {
    const s = start();
    s.cast('Lab Name');
    let q0: Question | undefined;
    s.drain('n', (q) => { if (askedFirst(q.ask)?.key === 'choose_card_name') q0 = q; return q.kind === 'choose_option' ? option(q, 'Lab Elf') : eagerAnswer(q); });
    const options = (q0 as { options: string[] }).options;
    expect(options).toEqual(expect.arrayContaining(['Lab Bear', 'Lab Relic', 'Forest']));
    for (const hidden of ['Lab Dragon', 'Lab Bolt']) expect(options).not.toContain(hidden);
    expect(names(s, 'hand')).toEqual(['Lab Elf']);
  });
  it('any other name may be typed, whatever its capitals; an empty one is refused', () => {
    const s = scene([{ hand: ['Lab Hunt'] }, { hand: ['Lab Dragon'], library: ['Lab Dragon', 'Island'] }]);
    s.cast('Lab Hunt');
    const asks: string[] = [];
    for (let i = 0; i < 12 && (s.question || s.snap!.stack.items.length); i++) {
      const q = s.question;
      if (!q) { s.act({ kind: 'pass', seat: s.snap!.stack.priority! }); continue; }
      asks.push(q.text);
      if (askedFirst(q.ask)?.key === 'choose_card_name') {
        const had = s.errors.length;
        expect(s.act({ kind: 'answer', seat: 0, answer: [' '] })).toBe(false);
        s.errors.length = had;
        s.act({ kind: 'answer', seat: 0, answer: ['lab dragon'] });
      } else s.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'dig' ? { top: q.fit, away: [] } : eagerAnswer(q) });
    }
    expect(names(s, 'exile', 1)).toEqual(['Lab Dragon', 'Lab Dragon']);
    expect(asks.join('\n')).toMatch(/take up to 2 cards named lab dragon/i);
  });
});

describe('battles', () => {
  const siege = (seats: Seat[], protector: number) => {
    const s = scene(seats.map((x, i) => (i ? x : { ...x, hand: [SIEGE] })));
    s.cast(SIEGE, 0);
    s.drain('c', (q) => (q.kind === 'choose_objects' && q.among.includes(`p${protector}`) ? [`p${protector}`] : eagerAnswer(q)));
    return { s, iid: s.t.players[0].zones.battlefield.find((x) => /Gobakhan/.test(s.t.defs[s.t.cards[x].defId].name))! };
  };
  it('one whose protector dies in the combat it is attacked in gets a new one as combat ends (704.5x)', () => {
    const { s, iid } = siege([{ battlefield: ['Lab Dragon', 'Lab Bear'] }, {}, {}, {}], 1);
    s.setup({ type: 'life', seat: 1, delta: -38 } as never);
    s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: s.find('Lab Dragon'), defender: 1 }, { iid: s.find('Lab Bear'), defender: 1, planeswalker: iid }] });
    for (let i = 0; i < 30 && s.t.step !== 'main2'; i++) {
      const q = s.question;
      if (q) { s.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' && q.among.includes('p2') ? ['p2'] : eagerAnswer(q) }); continue; }
      const w = s.snap!.stack.priority;
      if (w === null || !s.act({ kind: 'pass', seat: w })) s.act({ kind: 'advance', seat: 0, until: 'main2' });
    }
    expect(s.t.players[1].lost).toBeTruthy();
    expect(s.t.cards[iid].chosen?.protector).toBe('2');
  });
});

describe('the computer', () => {
  it('does not send attackers at a battle whose protector can block, when it is attacking somebody else (310.8d)', () => {
    const s = scene([{ hand: [SIEGE], battlefield: ['Lab Dragon', 'Lab Dragon', 'Lab Dragon'] }, { battlefield: ['Lab Dragon'] }, {}], 'main1');
    s.cast(SIEGE, 0);
    s.drain('c', (q) => (q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1'] : eagerAnswer(q)));
    const ai = new AiPlayer(0, s.behaviourOf, { rng: { next: () => 0.5 } as never });
    const turn = s.t.turn;
    for (let i = 0; i < 40 && s.t.turn === turn && s.t.step !== 'main2'; i++) {
      const w = driver.waitingOn(s.t);
      if (w === null || w === undefined) break;
      if (w !== 0) { s.act({ kind: 'pass', seat: w }); continue; }
      for (const e of driver.aiStep(s.t, 0, ai, s.behaviourOf)!.events) s.t = apply(s.t, e);
    }
    // All three at Cara, who has no creatures; none at the battle Opp's Dragon guards.
    expect(s.t.players.map((p) => p.life)).toEqual([40, 40, 25]);
    expect(s.t.cards[s.t.players[0].zones.battlefield.find((x) => /Gobakhan/.test(s.t.defs[s.t.cards[x].defId].name))!].counters.defense).toBe(3);
  });
  it('pays {S} from a snow land, not from a plain one (107.4h)', () => {
    const pays = (land: string) => {
      const s = scene([{ battlefield: [land] }, {}]);
      return new AiPlayer(0, s.behaviourOf, { rng: { next: () => 0.5 } as never }).payForAbility(viewFor(s.t, 0), '', '{S}');
    };
    expect(pays('Cold Field')).toMatchObject({ sources: [{ index: 0 }] });
    expect(pays('White Field')).toBeNull();
  });
});
