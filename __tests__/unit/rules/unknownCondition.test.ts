/**
 * The owner's game (2026-12-26): the computer's Fatal Push took Voja (mana value 5). Real cards and records, the computer
 * driven by the step the phone runs (rules/ai/driver.ts), Voja cast from the command zone, its ward paid with real mana or
 * with Treasures; the card data of the commander varied.
 */
import type { CardDef } from '@/game/types';
import { aiStep } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { defManaValue } from '@/rules/engine/halves';
import { predefinedTokenDef } from '@/rules/engine/tokens';
import { Scene } from '@/rules/scripts/judge-sim/scene';
import { defOf, oracleCards } from '@/rules/scripts/judge-sim/decks';

jest.setTimeout(170000);
const LANDS = ([['Mountain', 'R'], ['Forest', 'G'], ['Plains', 'W'], ['Swamp', 'B']] as const).map(([name, m]): CardDef => ({ id: `basic-${name}`, name, typeLine: `Basic Land — ${name}`, oracleText: `({T}: Add {${m}}.)`, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '', manaValue: 0 }));
const VOJA = 'Voja, Jaws of the Conclave';
const real = (): CardDef => defOf(oracleCards().get(VOJA)!);

function play(data: Partial<CardDef>, treasures = false) {
  const s = new Scene([
    { command: [VOJA], battlefield: ['Mountain', 'Forest', 'Forest', 'Plains', 'Plains'], library: Array(10).fill('Forest') },
    { hand: ['Fatal Push'], battlefield: treasures ? ['Swamp'] : Array(4).fill('Swamp'), library: Array(10).fill('Swamp') },
  ], { extra: [...LANDS, { ...real(), ...data }] });
  if (treasures) s.setup({ type: 'token_create', seat: 1, def: predefinedTokenDef('Treasure')!, count: 3 });
  s.act({ kind: 'start', flow: 'auto' });
  s.act({ kind: 'pass_level', seat: 1, level: 'computer' });
  const voja = s.find(VOJA, 0, 'command');
  s.act({ kind: 'cast', seat: 0, iid: voja });
  const ai = new AiPlayer(1, s.behaviourOf), asked: string[] = [], did: string[] = [];
  for (let i = 0; i < 60 && !s.crashed; i++) {
    const p = s.snap?.pending, seat = p?.seat ?? s.snap?.stack.priority;
    if (seat === undefined || seat === null) break;
    if (seat === 1) {
      const q = s.question;
      const push = s.t.players[1].zones.hand.find((x) => s.name(x) === 'Fatal Push');
      const onField = s.zoneOf(voja) === 'battlefield';
      if (!p && push && onField && !did.includes('push')) { did.push('push'); if (s.act({ kind: 'cast', seat: 1, iid: push })) continue; }
      if (!p && push && !onField) { s.act({ kind: 'pass', seat: 1 }); continue; }
      const step = aiStep(s.t, 1, ai, s.behaviourOf);
      if (!step?.action) break;
      if (q) asked.push(`${q.text} => ${JSON.stringify((step.action as { answer?: unknown }).answer)}`);
      s.act(step.action);
    } else if (p) { asked.push(`YOU ${s.question!.text}`); s.act({ kind: 'answer', seat: 0, answer: q0(s) }); }
    else if (s.snap!.stack.items.length || !did.length) s.act({ kind: 'pass', seat: 0 });
    else break;
  }
  if (process.env.SHOW) console.log(JSON.stringify(data), treasures, s.zoneOf(voja), s.crashed, '\n', [...s.errors, ...asked, ...s.notes].join('\n'));
  return { s, voja, asked, did };
}
const q0 = (s: Scene) => { const q = s.question!; return q.kind === 'may' ? false : 'among' in q ? [] : false; };

describe.each([['real mana', false], ['Treasures', true]] as const)('Fatal Push at Voja, ward paid with %s', (_n, treasures) => {
  it.each([
    ['complete card data', {}],
    ['a cost and no mana value', { manaValue: null }],
    ['neither a cost nor a mana value', { manaValue: null, manaCost: null }],
  ] as [string, Partial<CardDef>][])('%s: Voja stays', (_d, data) => {
    const { s, voja, asked } = play(data, treasures);
    expect(asked.join('\n')).toMatch(/ward|\{3\}/i);
    expect(s.all('Fatal Push', 1, 'graveyard')).toHaveLength(1);
    expect(s.zoneOf(voja)).toBe('battlefield');
    if (data.manaCost === null) expect(s.notes.join('\n')).toMatch(/Fatal Push: the engine can't tell if .*Opp said no/);
  });
});

describe('a mana value the card data lacks is worked out from the cost (202.3)', () => {
  const push = (cost: string | null, over: Partial<CardDef> = {}, revolt = false, answer?: boolean) => {
    const beast: CardDef = { id: 'beast', name: 'Lab Beast', typeLine: 'Creature — Beast', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '3', toughness: '3', manaCost: cost, manaValue: null, ...over };
    const s = new Scene([{ battlefield: ['Lab Beast'] }, { hand: ['Fatal Push'], battlefield: ['Swamp', 'Lab Relic'] }], { extra: [...LANDS, beast] });
    s.t = { ...s.t, activeSeat: 1 };
    s.act({ kind: 'start' });
    if (revolt) s.act({ kind: 'by_hand', seat: 1, events: [{ type: 'move', seat: 1, iids: [s.find('Lab Relic', 1)], to: 'graveyard' }] });
    s.act({ kind: 'cast', seat: 1, iid: s.find('Fatal Push', 1), targets: { t0: [{ iid: s.find('Lab Beast') }] } } as never);
    for (let i = 0; i < 12 && s.zoneOf(s.find('Fatal Push', 1)) !== 'graveyard'; i++) {
      const q = s.question;
      if (q) { if (q.kind === 'may' && answer === undefined) break; s.act({ kind: 'answer', seat: s.snap!.pending!.seat, answer: q.kind === 'may' ? answer! : 'among' in q ? [s.find('Lab Beast')] : false }); }
      else s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    }
    expect(s.crashed).toBeUndefined();
    return { s, dead: s.all('Lab Beast', 0, 'graveyard').length === 1, asked: s.question?.text };
  };
  it.each([
    ['{1}{G}', false, true], ['{2}{R}{G}{W}', false, false], ['{3}{G}', false, false],
    ['{3}{G}', true, true], ['{2}{R}{G}{W}', true, false], ['{X}{G}', false, true],
  ])('cost %s, revolt %s: destroyed %s', (cost, revolt, dead) => {
    const r = push(cost, {}, revolt);
    expect(r.asked).toBeUndefined();
    expect(r.dead).toBe(dead);
  });
  it('with neither, the player is asked; what was said is told to all, and "no" does nothing', () => {
    expect(push(null).asked).toMatch(/is it true that/);
    const no = push(null, {}, false, false);
    expect(no.dead).toBe(false);
    expect(no.s.notes.join('\n')).toMatch(/Fatal Push: the engine can't tell if .*mana value 2 or less.*Opp said no/);
    expect(push(null, {}, false, true).dead).toBe(true);
  });

  const def = (d: Partial<CardDef>): CardDef => ({ id: 'x', name: 'X', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...d });
  it.each([
    ['the number wins', { manaValue: 7, manaCost: '{G}' }, 7],
    ['hybrid and Phyrexian', { manaCost: '{2/W}{G/U}{B/P}' }, 4],
    ['a land without data', { typeLine: 'Land' }, 0],
    ['a token without data', { id: 'token:custom:bear' }, 0],
    ['a card printed with no cost', { manaCost: '' }, 0],
    ['nothing known', {}, undefined],
    ['a split card: both halves', { name: 'A // B', typeLine: 'Instant // Sorcery', manaCost: '{1}{U} // {3}{R}' }, 6],
    ['an adventurer card: its permanent', { name: 'A // B', typeLine: 'Creature — Elf // Sorcery — Adventure', manaCost: '{1}{G} // {3}{R}' }, 2],
    ['a double-faced card: its front', { name: 'A // B', typeLine: 'Creature — Elf // Creature — Elf', manaCost: '{2}{G}', faces: [{ name: 'A', typeLine: 'Creature — Elf', oracleText: '', imageNormal: null, imageSmall: null }, { name: 'B', typeLine: 'Creature — Elf', oracleText: '', imageNormal: null, imageSmall: null }] }, 3],
  ] as [string, Partial<CardDef>, number | undefined][])('%s', (_n, d, mv) => { expect(defManaValue(def(d))).toBe(mv); });
});
