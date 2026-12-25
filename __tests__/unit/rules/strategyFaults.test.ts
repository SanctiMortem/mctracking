/**
 * Strategy council 2026-12-24, engine faults (S-nn): found by playing the lines of the three deck guides (Yedora, Atla,
 * Goro-Goro) through the engine. Council records by card name, or made-up cards; no printed text.
 */
import { predefinedTokenDef } from '@/rules/engine/tokens';
import { costTotal } from '@/rules/engine/mana';
import { spellCost } from '@/rules/engine/costs';
import { strictSources } from '@/rules/engine/manaSources';
import { AiPlayer } from '@/rules/ai/player';
import { viewFor } from '@/game/view';
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';

jest.setTimeout(240000);

const made = (name: string, typeLine: string, extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText: '', manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const rec = (name: string, abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as never;
const taps = (produces: string[], more: Record<string, unknown> = {}) => ({ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces, ...more }], isManaAbility: true });
/** The stock basic lands have no text: these tap for mana. */
const LANDS = { extra: [made('Greenwood', 'Land'), made('Redrock', 'Land'), made('Whitefield', 'Land')], behaviours: { Greenwood: rec('Greenwood', [taps(['{G}'])]), Redrock: rec('Redrock', [taps(['{R}'])]), Whitefield: rec('Whitefield', [taps(['{W}'])]) } };
const scene = (seats: Placement[], opts: ConstructorParameters<typeof Scene>[1] = {}) => {
  const s = new Scene(seats.map((x) => ({ library: Array(12).fill('Island'), ...x })), { turn: 9, ...opts });
  s.start();
  return s;
};
/** Answer with the named cards or players when they are offered, else the plain choice. */
const pick = (s: Scene, ...names: string[]) => (q: Question): Answer => {
  if ('among' in q && Array.isArray(q.among)) {
    const hit = names.flatMap((n) => { const i = (q.among as string[]).find((x) => x === n || (s.t.cards[x] && s.name(x) === n)); return i ? [i] : []; });
    if (hit.length) return hit.slice(0, (q as { max?: number }).max ?? 1);
  }
  return eagerAnswer(q);
};
const use = (s: Scene, name: string, index = 0, seat = 0, more: Record<string, unknown> = {}) => s.act({ kind: 'activate', seat, iid: s.find(name, seat, 'battlefield'), index, pay: { self: true }, ...more } as never, `use ${name}`);
const inZone = (s: Scene, name: string, zone: 'graveyard' | 'library' | 'exile' | 'battlefield' | 'hand' | 'command', seat = 0) => s.all(name, seat, zone).length;
const move = (s: Scene, seat: number, iids: string[], to: string) => s.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids, to }] } as never, `move to ${to}`);

const BLIGHT = 'Blightsteel Colossus';

describe('S-03: "if this would be put into a graveyard from anywhere, shuffle it into its owner\'s library instead" (614.6)', () => {
  it('sacrificed: it is in the library, not the graveyard, and it never died (700.4)', () => {
    const s = scene([{ battlefield: [BLIGHT, "Ashnod's Altar", 'Watcher'] }, {}], {
      extra: [made('Watcher', 'Enchantment')],
      behaviours: { Watcher: rec('Watcher', [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'] } }, effects: [{ kind: 'gain_life', who: 'you', amount: 1 }] }]) },
    });
    use(s, "Ashnod's Altar"); s.drain('sac', pick(s, BLIGHT));
    expect(s.errors).toEqual([]);
    expect([inZone(s, BLIGHT, 'battlefield'), inZone(s, BLIGHT, 'graveyard'), inZone(s, BLIGHT, 'library')]).toEqual([0, 0, 1]);
    expect(s.t.players[0].life).toBe(40);
    expect(s.notes.join('\n')).not.toMatch(/by hand/);
  });

  it('as an Egg with toughness 0 it gives Atla no reveal (704.5f, 614.6)', () => {
    const A = 'Atla Palani, Nest Tender';
    const s = scene([{ battlefield: [A, 'Mirror Entity', BLIGHT], library: ['Lab Bear', 'Lab Elf', 'Lab Dragon', 'Lab Bear', 'Lab Bear'] }, {}]);
    use(s, 'Mirror Entity', 1, 0, { x: 0 }); s.drain('X=0', pick(s));
    expect(inZone(s, BLIGHT, 'graveyard')).toBe(0);
    // Atla and the Entity died: two reveals.
    expect(s.t.players[0].zones.battlefield).toHaveLength(2);
  });

  it('discarded or milled: from a hand or a library too', () => {
    const s = scene([{ hand: [BLIGHT], library: ['Island', BLIGHT, 'Island'] }, {}]);
    move(s, 0, [s.find(BLIGHT, 0, 'hand')], 'graveyard');
    expect([inZone(s, BLIGHT, 'graveyard'), inZone(s, BLIGHT, 'library')]).toEqual([0, 2]);
    s.act({ kind: 'manual', seat: 0, events: [{ type: 'mill', seat: 0, count: 4 }] } as never);
    expect([inZone(s, BLIGHT, 'graveyard'), inZone(s, BLIGHT, 'library'), inZone(s, 'Island', 'graveyard')]).toEqual([0, 2, 2]);
  });

  it('face down it has no such text (708.2): it dies like any creature', () => {
    const s = scene([{ battlefield: [BLIGHT] }, {}]);
    s.setup({ type: 'flip', seat: 0, iid: s.find(BLIGHT), faceDown: true } as never);
    move(s, 0, [s.find(BLIGHT, 0, 'battlefield')], 'graveyard');
    expect(inZone(s, BLIGHT, 'graveyard')).toBe(1);
  });

  it('beside "exile it instead", its controller chooses which applies (616.1)', () => {
    const s = scene([{ battlefield: [BLIGHT] }, { battlefield: ['Dauthi Voidwalker'] }]);
    move(s, 0, [s.find(BLIGHT, 0, 'battlefield')], 'graveyard');
    const q = s.question as Extract<Question, { kind: 'choose_option' }>;
    expect(q?.kind).toBe('choose_option');
    s.act({ kind: 'answer', seat: 0, answer: q.options.indexOf(BLIGHT) } as never);
    expect([inZone(s, BLIGHT, 'exile'), inZone(s, BLIGHT, 'library')]).toEqual([0, 1]);
  });
});

describe('S-04: mana that may only be spent on certain things pays for nothing else (106.6, 601.2h)', () => {
  const RESTRICTED = {
    extra: [...LANDS.extra, made('Kin Cave', 'Land'), made('Tri Ogre', 'Creature — Ogre', { manaCost: '{R}{G}{W}', manaValue: 3, power: '4', toughness: '4' }), made('Tri Elf', 'Creature — Elf', { manaCost: '{R}{G}{W}', manaValue: 3, power: '4', toughness: '4' })],
    behaviours: { ...LANDS.behaviours,
      'Kin Cave': rec('Kin Cave', [taps(['{C}']), taps([], { amount: 1, choice: 'any_color', spendOn: [{ quantifier: 'a', noun: 'spell', types: ['creature', 'Elf'] }] })]),
      'Tri Ogre': rec('Tri Ogre', []), 'Tri Elf': rec('Tri Elf', []) },
  };
  const decide = (hand: string) => {
    const s = scene([{ battlefield: ['Kin Cave', 'Greenwood', 'Redrock'], hand: [hand] }, {}], RESTRICTED);
    return { s, a: new AiPlayer(0, s.behaviourOf).decide(viewFor(s.t, 0)) };
  };
  it('the computer does not count it for a creature of another type', () => {
    expect(decide('Tri Ogre').a?.kind).not.toBe('cast');
  });
  it('and does for one it may pay for, with the ability that says so', () => {
    const { s, a } = decide('Tri Elf');
    expect(a).toMatchObject({ kind: 'cast', iid: s.find('Tri Elf', 0, 'hand'), pay: { sources: expect.arrayContaining([{ iid: s.find('Kin Cave'), index: 1 }]) } });
    s.act(a!); s.drain();
    expect(s.notes.join('\n')).not.toMatch(/by hand/);
    expect(inZone(s, 'Tri Elf', 'battlefield')).toBe(1);
  });
});


describe('S-05: a card played with its land face up enters as a land (712.12, 603.6a)', () => {
  it('landfall sees it', () => {
    const s = scene([{ battlefield: ['Tireless Provisioner'], hand: ['Khalni Ambush // Khalni Territory'] }, {}]);
    s.act({ kind: 'play_land', seat: 0, iid: s.t.players[0].zones.hand[0] } as never); s.drain();
    expect(inZone(s, 'Food', 'battlefield') + inZone(s, 'Treasure', 'battlefield')).toBe(1);
    expect(s.chars(s.find('Khalni Ambush // Khalni Territory', 0, 'battlefield'))!.typeLine).toBe('Land');
  });
});

describe('S-06: "when you do, if …, put a counter on target creature and it gains trample" (603.12, 608.2c)', () => {
  it('the creature targeted gains it, not the land that entered', () => {
    const s = scene([{ battlefield: ['Earthbender Ascension', 'Lab Bear'], hand: ['Forest'] }, {}]);
    s.setup({ type: 'counter', seat: 0, iid: s.find('Earthbender Ascension'), kind: 'quest', delta: 3 } as never);
    s.act({ kind: 'play_land', seat: 0, iid: s.find('Forest', 0, 'hand') } as never); s.drain('landfall', pick(s, 'Lab Bear'));
    const bear = s.chars(s.find('Lab Bear', 0, 'battlefield'))!, land = s.chars(s.find('Forest', 0, 'battlefield'))!;
    expect([bear.power, bear.keywords.includes('trample'), land.keywords.includes('trample')]).toEqual([3, true, false]);
  });
});

describe('S-07: "costs {1} less for each creature" counts what is a creature now (601.2f, 613.1d)', () => {
  it('eight Forests with Life and Limb: Blasphemous Act costs {R}', () => {
    const s = scene([{ hand: ['Blasphemous Act'] }, { battlefield: ['Life and Limb', ...Array(8).fill('Forest')] }]);
    const view = { table: s.t, overlay: s.snap!.overlay };
    expect(costTotal(spellCost(view as never, s.behaviourOf, 0 as never, s.find('Blasphemous Act', 0, 'hand'))!.parts)).toBe(1);
  });
});

describe('S-08: mana the automatic payment left out', () => {
  const ai = (s: Scene) => new AiPlayer(0 as never, s.behaviourOf as never).manaSources(viewFor(s.t, 0 as never)).map((x) => s.name(x.iid)).sort();
  it('a Gold token (sacrifice it, no {T}), for the pay sheet and the computer; a creature that does the same stays a choice', () => {
    const s = scene([{ battlefield: ['Spawnling'] }, {}], { extra: [made('Spawnling', 'Creature — Eldrazi Spawn', { power: '0', toughness: '1' })],
      behaviours: { Spawnling: rec('Spawnling', [{ kind: 'activated', costs: [{ kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true }]) } });
    s.setup({ type: 'token_create', seat: 0, def: predefinedTokenDef('Gold')!, count: 1 } as never);
    expect(strictSources({ table: s.t, overlay: s.snap!.overlay } as never, s.behaviourOf, 0 as never).map((x) => s.name(x.iid))).toEqual(['Gold']);
    expect(ai(s)).toEqual(['Gold']);
  });
  it('for the computer: a land that is a Forest by an effect, face down (Yedora) or not (305.6)', () => {
    const s = scene([{ battlefield: ['Yavimaya, Cradle of Growth', 'Yedora, Grave Gardener', 'Lab Bear'] }, {}]);
    expect(ai(s)).toEqual(['Yavimaya, Cradle of Growth']);
    move(s, 0, [s.find('Lab Bear', 0, 'battlefield')], 'graveyard'); s.drain();
    expect(ai(s)).toEqual(['Lab Bear', 'Yavimaya, Cradle of Growth']);
  });
  it('for the computer: a face-down creature taps for nothing (708.2)', () => {
    const s = scene([{ battlefield: ['Elvish Mystic'] }, {}]);
    s.setup({ type: 'flip', seat: 0, iid: s.find('Elvish Mystic'), faceDown: true } as never);
    expect(ai(s)).toEqual([]);
  });
});

describe('S-09: the computer pays for the mode of a spree spell too (702.172a, 601.2f)', () => {
  const at = (lands: number) => {
    const s = scene([{ battlefield: Array(lands).fill('Redrock'), hand: ['Spree Bolt'] }, {}], { extra: [...LANDS.extra, made('Spree Bolt', 'Sorcery', { manaCost: '{R}', colors: ['R'] })],
      behaviours: { ...LANDS.behaviours, 'Spree Bolt': rec('Spree Bolt', [{ kind: 'keyword', name: 'spree' }, { kind: 'spell', effects: [{ kind: 'choose_modes', min: 1, max: 2, modeCosts: ['{R}', '{2}'], modes: [[{ kind: 'draw', who: 'you', amount: 2 }], [{ kind: 'gain_life', who: 'you', amount: 2 }]] }] }]) } });
    return new AiPlayer(0 as never, s.behaviourOf as never).payFor(viewFor(s.t, 0 as never), s.find('Spree Bolt', 0, 'hand'));
  };
  it('one land is not enough, two are', () => {
    expect(at(1)).toBeNull();
    expect((at(2) as { sources: unknown[] }).sources).toHaveLength(2);
  });
});
