/**
 * Round 3, cards M–Z: what the card lab still left "by hand" for the pod's decks, now through the
 * engine at the live table. Made-up cards; records are given directly where the reader can't word it.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { cast as castSelf, chars, commander, names, notes, rec, settle, setup, spell, table, toStep, toTurn, where, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const EXTRA: Record<string, CardSpec> = { Giant: ['Creature — Giant', '', ['6', '6'], 6] };
/** A table of made-up cards (the kit's stock ones plus these), ids kept stable. */
const live = (cards: Record<string, CardSpec>, seats: string[][], records: Record<string, CardBehaviour> = {}) => table({ ...EXTRA, ...cards }, seats, records, false);
const cast = (g: LiveTable, name: string, seat = 0) => castSelf(g, name, seat);
/** Cast paying with the named lands' mana abilities (the mana is followed, unlike "I paid myself"). */
const castWith = (g: LiveTable, name: string, lands: string[], seat = 0) => g.act({ kind: 'cast', seat, iid: g.hand(name, seat), pay: { sources: lands.map((iid) => ({ iid, index: 0 })) } });
/** Pass priority until the table reaches `step` or something is asked. */
function passUntil(g: LiveTable, step: string) {
  for (let i = 0; i < 30 && g.t.step !== step && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
}
void chars; void commander; void toStep; void toTurn; void where; void castWith; void rec; void (0 as unknown as Q);

describe('a number compared with the target\'s own (Mandate-style wipes)', () => {
  const CARDS = { Edict: ['Sorcery', ''] as CardSpec };
  const records = { Edict: spell('Edict', [{ kind: 'destroy', what: { quantifier: 'each', types: ['creature'], stat: { stat: 'power', op: '<', value: { stat: 'power', of: { quantifier: 'target', types: ['creature'], controller: 'you' } } } } }]) };

  it('targets a creature you control and destroys every creature with less power than it', () => {
    const g = live(CARDS, [['Edict', 'Ogre', 'Bear'], ['Giant', 'Elf', 'Ogre']], records);
    g.put(0, 'Ogre', 'Bear').put(1, 'Giant', 'Elf', 'Ogre');
    g.act({ kind: 'start' });
    cast(g, 'Edict');
    // The one target is a creature you control (never an opponent's).
    expect([...(g.question as { among: string[] }).among].sort()).toEqual([...g.field('Ogre'), ...g.field('Bear')].sort());
    settle(g, (q) => (q.kind === 'choose_objects' ? [g.field('Ogre')[0]] : true));
    expect(names(g, 'battlefield').filter((n) => n !== 'Forest')).toEqual(['Ogre']);
    expect(names(g, 'battlefield', 1).sort()).toEqual(['Giant', 'Ogre']);
    expect(notes(g)).not.toMatch(/can't check/);
  });
});

describe('mana value of a card with no mana cost (202.3a)', () => {
  const CARDS = { Titan: ['Creature — Giant', 'When this creature enters, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.', ['6', '6'], 6] as CardSpec, Hut: ['Land', ''] as CardSpec };

  it('a land card in the graveyard has mana value 0 and is offered; a 4-drop is not', () => {
    const g = live(CARDS, [['Titan', 'Hut', 'Ogre', 'Bear'], []]);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Hut'), g.hand('Ogre'), g.hand('Bear')], to: 'graveyard' });
    g.act({ kind: 'start' });
    cast(g, 'Titan');
    let offered: string[] = [];
    settle(g, (q) => { if (q.kind === 'choose_objects') { offered = q.among.map((i) => g.t.defs[g.t.cards[i].defId].name).sort(); return [q.among.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Hut')!]; } return true; });
    expect(offered).toEqual(['Bear', 'Hut']);
    expect(names(g, 'battlefield')).toContain('Hut');
    expect(notes(g)).not.toMatch(/can't check/);
  });
});

describe('can only attack alone; life total becomes 1; assigns no combat damage', () => {
  const CARDS = { Tormentor: ['Creature — Demon', 'This creature can only attack alone.\nWhenever this creature attacks a player and isn\'t blocked, that player\'s life total becomes 1. This creature assigns no combat damage this combat.', ['1', '4']] as CardSpec };

  it('refuses an attack with a second creature (508.1c)', () => {
    const g = live(CARDS, [['Tormentor', 'Bear'], ['Elf']]);
    g.put(0, 'Tormentor', 'Bear').put(1, 'Elf').act({ kind: 'start' });
    passUntil(g, 'declare_attackers');
    expect(g.question?.kind).toBe('choose_objects');
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Tormentor')[0], g.field('Bear')[0]] });
    // Asked again, with the reason.
    expect(g.question?.text).toMatch(/Not allowed: Tormentor can only attack alone/);
  });

  it('attacking alone and unblocked: the defending player goes to 1 life and takes no combat damage', () => {
    const g = live(CARDS, [['Tormentor', 'Bear'], ['Elf']]);
    g.put(0, 'Tormentor', 'Bear').put(1, 'Elf').act({ kind: 'start' });
    passUntil(g, 'declare_attackers');
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Tormentor')[0]] });
    // Blocks: none.
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'end');
    expect(g.t.players[1].life).toBe(1);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('reselect what an attacker is attacking (508.7)', () => {
  const CARDS = { Signpost: ['Artifact', 'Flash\nWhen this artifact enters during the declare attackers step, you may reselect which player or permanent target attacking creature is attacking.'] as CardSpec };

  it('the attacker is pointed at another opponent of its controller, and deals its damage there', () => {
    const g = live(CARDS, [['Ogre'], ['Signpost'], []]);
    g.put(0, 'Ogre').act({ kind: 'start' });
    passUntil(g, 'declare_attackers');
    const ogre = g.field('Ogre')[0];
    // Attack Ana (seat 1).
    settle(g, (q) => (q.kind === 'choose_objects' && q.among.includes(ogre) ? [ogre] : q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1'] : q.kind === 'choose_option' ? q.options.findIndex((o) => /Ana/.test(String(o))) : true));
    expect(g.snap.overlay.combat?.attackers).toMatchObject([{ iid: ogre, defender: 1 }]);
    expect(g.t.step).toBe('declare_attackers');
    if (g.snap.stack.priority === 0) g.act({ kind: 'pass', seat: 0 });
    expect([g.t.step, g.snap.stack.priority]).toEqual(['declare_attackers', 1]);
    cast(g, 'Signpost', 1);
    // Resolve the artifact; its trigger targets the Ogre; "you may": yes; the only other choice is Cara.
    let asked = '';
    settle(g, (q) => { if (q.kind === 'choose_objects' && q.among.includes('p2')) { asked = q.text; expect(q.among).toEqual(['p2']); return ['p2']; } return q.kind === 'choose_objects' ? [q.among[0]] : true; });
    expect(asked).toMatch(/now attacks which player/);
    passUntil(g, 'end');
    settle(g, (q) => (q.kind === 'choose_objects' ? [] : true));
    passUntil(g, 'end');
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.players[2].life).toBe(36);
  });

  it('outside the declare attackers step it does not trigger', () => {
    const g = live(CARDS, [['Signpost', 'Ogre'], []]);
    g.put(0, 'Ogre').act({ kind: 'start' });
    cast(g, 'Signpost');
    settle(g);
    expect(names(g, 'battlefield')).toContain('Signpost');
    expect(g.snap.stack.items).toHaveLength(0);
  });
});

describe('mana that makes your commander enter with counters (106.6, Opal-Palace style)', () => {
  const CARDS: Record<string, CardSpec> = {
    Palace: ['Land', ''],
    Captain: ['Legendary Creature — Human', '', ['2', '2'], 2, '{1}{G}'],
    Squire: ['Creature — Human', '', ['1', '1'], 2, '{1}{G}'],
  };
  const records = { Palace: rec('Palace', [
    { kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{C}'] }], isManaAbility: true },
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }], isManaAbility: true, effects: [{ kind: 'add_mana', produces: [], amount: 1, choice: 'commander_identity',
      grantsSpell: { entersWith: { counter: '+1/+1', amount: { ref: 'commander_casts', of: { quantifier: 'that' } }, ifSpell: { quantifier: 'a', is: ['commander'] } } } }] },
  ]) };
  const start = (hand: string[]) => {
    const g = live(CARDS, [['Captain', 'Palace', 'Forest', 'Forest', ...hand], []], records);
    const cap = commander(g, 'Captain');
    g.put(0, 'Palace', 'Forest', 'Forest').act({ kind: 'start' });
    return { g, cap };
  };
  const viaPalace = (g: LiveTable, iid: string) => {
    const [f1, f2] = g.field('Forest');
    // One Forest pays the Palace's {1}; the Palace's mana and the other Forest pay for the spell.
    g.act({ kind: 'activate', seat: 0, iid: f1, index: 0 });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Palace')[0], index: 1, color: 'G' } as never);
    g.act({ kind: 'cast', seat: 0, iid, pay: { sources: [{ iid: f2, index: 0 }] } });
    settle(g);
  };

  it('the commander enters with a +1/+1 counter for each time it was cast from the command zone', () => {
    const { g, cap } = start([]);
    viaPalace(g, cap);
    const at = where(g, 'Captain')!;
    expect(at.zone).toBe('battlefield');
    expect(g.t.cards[at.iid].counters['+1/+1']).toBe(1);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('another spell paid with that mana gets nothing', () => {
    const { g } = start(['Squire']);
    viaPalace(g, g.hand('Squire'));
    expect(g.t.cards[g.field('Squire')[0]].counters['+1/+1'] ?? 0).toBe(0);
  });
});

describe('mana that can only turn permanents face up (106.6, 702.37e)', () => {
  const CARDS: Record<string, CardSpec> = {
    Zealot: ['Creature — Elf Druid', '{T}: Add two mana of any one color. Spend this mana only to turn permanents face up.', ['0', '4']],
    Lurker: ['Creature — Beast', 'Morph {1}{G}', ['4', '4'], 5, '{4}{G}'],
    Bear2: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  };
  const start = () => {
    const g = live(CARDS, [['Zealot', 'Lurker', 'Bear2'], []]);
    g.put(0, 'Zealot', 'Lurker');
    setup(g, { type: 'flip', seat: 0, iid: g.field('Lurker')[0], faceDown: true });
    g.act({ kind: 'start' });
    return g;
  };

  it('pays a morph cost', () => {
    const g = start();
    const lurker = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    g.act({ kind: 'turn_face_up', seat: 0, iid: lurker, pay: { sources: [{ iid: g.field('Zealot')[0], index: 0, color: 'G' }] } });
    expect(g.t.cards[lurker].faceDown).toBeFalsy();
    expect(g.snap.tied?.['0'] ?? []).toEqual([]);
    expect(notes(g)).not.toMatch(/doesn't cover|by hand/);
  });

  it("doesn't pay for a spell: the mana stays, and the engine says the cost isn't covered", () => {
    const g = start();
    g.act({ kind: 'activate', seat: 0, iid: g.field('Zealot')[0], index: 0, color: 'G' } as never);
    expect(notes(g)).toMatch(/only for turning permanents face up/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bear2'), pay: { sources: [] } });
    expect(g.snap.tied?.['0']?.[0]?.mana).toEqual({ G: 2 });
  });
});

describe('"the next face-down creature spell you cast this turn costs {3} less"; face-up triggers twice', () => {
  const CARDS: Record<string, CardSpec> = {
    Projector: ['Artifact', '{T}: The next face-down creature spell you cast this turn costs {3} less to cast.\nIf turning a face-down permanent face up causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.'],
    Lurker: ['Creature — Beast', 'Morph {G}\nWhen this creature is turned face up, you gain 3 life.', ['4', '4'], 5, '{4}{G}'],
    Sneak: ['Creature — Rogue', 'Morph {G}', ['1', '1'], 2, '{1}{U}'],
  };
  const faceDown = (g: LiveTable, name: string, lands: string[]) => g.act({ kind: 'cast', seat: 0, iid: g.hand(name), info: { faceDown: 'morph' }, pay: { sources: lands.map((iid) => ({ iid, index: 0 })) } });

  it('the first face-down spell is free, the second costs {3} again', () => {
    const g = live(CARDS, [['Projector', 'Lurker', 'Sneak', 'Forest', 'Forest', 'Forest'], []]);
    g.put(0, 'Projector', 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Projector')[0], index: 0 });
    settle(g);
    faceDown(g, 'Lurker', []);
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(0);
    expect(notes(g)).not.toMatch(/doesn't cover|by hand/);
    settle(g);
    expect(g.t.players[0].zones.battlefield.filter((i) => g.t.cards[i].faceDown)).toHaveLength(1);
    // Used up: the next one is {3}.
    faceDown(g, 'Sneak', g.field('Forest'));
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(3);
    expect(g.field('Forest').every((i) => g.t.cards[i].tapped)).toBe(true);
  });

  it('a face-up spell does not use it', () => {
    const g = live(CARDS, [['Projector', 'Sneak', 'Forest', 'Forest'], []]);
    g.put(0, 'Projector', 'Forest', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Projector')[0], index: 0 });
    settle(g);
    castWith(g, 'Sneak', g.field('Forest'));
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(2);
    expect((g.snap.overlay.playerEffects ?? []).some((p) => p.next)).toBe(true);
  });

  it('"when this is turned face up" triggers an additional time', () => {
    const g = live(CARDS, [['Projector', 'Lurker', 'Forest'], []]);
    g.put(0, 'Projector', 'Lurker', 'Forest');
    setup(g, { type: 'flip', seat: 0, iid: g.field('Lurker')[0], faceDown: true });
    g.act({ kind: 'start' });
    const lurker = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    g.act({ kind: 'turn_face_up', seat: 0, iid: lurker, pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }] } });
    expect(g.snap.stack.items).toHaveLength(2);
    settle(g);
    expect(g.t.players[0].life).toBe(46);
  });
});

describe('prevent 1 of each damage; "you or another permanent you control becomes the target" (Valkmira-style)', () => {
  const CARDS: Record<string, CardSpec> = { Aegis: ['Legendary Artifact', ''], Zap: ['Instant', 'Zap deals 3 damage to any target.'] };
  const yours = { quantifier: 'a', noun: 'permanent', controller: 'you', orPlayer: 'you' } as const;
  const records = { Aegis: rec('Aegis', [
    { kind: 'replacement', effect: { kind: 'prevent', damageFrom: { quantifier: 'a', controller: 'opponent' }, damageTo: { ...yours }, amount: 1 } },
    { kind: 'triggered', event: { on: 'becomes_target', what: { ...yours, quantifier: 'another' }, by: 'spell_or_ability', of: 'opponent' },
      effects: [{ kind: 'unless_pays', who: 'that_player', costs: [{ kind: 'mana', mana: '{1}' }], effects: [{ kind: 'counter_spell', what: { quantifier: 'that', noun: 'spell_or_ability' } }] }] },
  ]) };
  const start = () => { const g = live(CARDS, [['Zap', 'Zap'], ['Aegis', 'Ogre']], records); g.put(1, 'Aegis', 'Ogre').act({ kind: 'start' }); return g; };

  it('targeting the player: its controller pays {1} or it is countered; paid, it deals 1 less', () => {
    const g = start();
    castSelf(g, 'Zap', 0, [{ seat: 1 }]);
    expect(g.stackNames()).toContain('Aegis');
    let asked = '';
    settle(g, (q) => { if (q.kind === 'pay') { asked = q.text; return true; } return true; });
    expect(asked).toMatch(/Gabo: Aegis — pay \{1\}/);
    expect(g.t.players[1].life).toBe(38);
    // The second one isn't paid for: countered, no damage.
    castSelf(g, 'Zap', 0, [{ seat: 1 }]);
    settle(g, (q) => (q.kind === 'pay' ? false : true));
    expect(g.t.players[1].life).toBe(38);
    expect(names(g, 'graveyard')).toEqual(['Zap', 'Zap']);
  });

  it('targeting another permanent of that player triggers too, and its damage is 1 less', () => {
    const g = start();
    const ogre = g.field('Ogre', 1)[0];
    castSelf(g, 'Zap', 0, [ogre]);
    expect(g.stackNames()).toContain('Aegis');
    settle(g, (q) => (q.kind === 'pay' ? true : true));
    expect(g.snap.overlay.damage?.[ogre]).toBe(2);
    // The Aegis itself being targeted doesn't trigger ("another").
    castSelf(g, 'Zap', 0, [g.field('Aegis', 1)[0]]);
    expect(g.stackNames()).toEqual(['Zap']);
  });
});

describe('"when you discard one or more nonland cards this way, … up to that many targets" (603.12)', () => {
  const CARDS: Record<string, CardSpec> = {
    Cryo: ['Creature — Human Wizard', 'When this creature enters, draw two cards, then discard two cards. When you discard one or more nonland cards this way, tap up to that many target creatures and put a stun counter on each of them.', ['2', '2']],
    Hut: ['Land', ''],
  };
  const start = (hand: string[]) => { const g = live(CARDS, [['Cryo', ...hand], ['Ogre', 'Bear', 'Elf']]); g.put(1, 'Ogre', 'Bear', 'Elf').act({ kind: 'start' }); return g; };
  const nm = (g: LiveTable, i: string) => g.t.defs[g.t.cards[i].defId].name;

  it('two nonland cards discarded: up to two targets, each tapped with a stun counter', () => {
    const g = start(['Shock', 'Murder']);
    cast(g, 'Cryo');
    let max = -1;
    settle(g, (q) => {
      if (q.kind !== 'choose_objects') return true;
      if (/discard/.test(q.text)) return q.among.filter((i) => ['Shock', 'Murder'].includes(nm(g, i))).slice(0, q.max);
      max = q.max;
      return q.among.filter((i) => ['Ogre', 'Bear'].includes(nm(g, i)));
    });
    expect(max).toBe(2);
    const [ogre, bear, elf] = ['Ogre', 'Bear', 'Elf'].map((n) => g.field(n, 1)[0]);
    expect([ogre, bear, elf].map((i) => [g.t.cards[i].tapped, g.t.cards[i].counters.stun ?? 0])).toEqual([[true, 1], [true, 1], [false, 0]]);
    expect(notes(g)).not.toMatch(/by hand/);
  });

  it('only lands discarded: no trigger at all', () => {
    const g = start(['Hut', 'Hut']);
    cast(g, 'Cryo');
    let targetsAsked = false;
    settle(g, (q) => {
      if (q.kind !== 'choose_objects') return true;
      if (/discard/.test(q.text)) return q.among.filter((i) => nm(g, i) === 'Hut').slice(0, q.max);
      targetsAsked = true;
      return [];
    });
    expect(targetsAsked).toBe(false);
    expect(g.field('Ogre', 1).map((i) => g.t.cards[i].tapped)).toEqual([false]);
  });
});

describe('"as this transforms into …, you get an emblem" (not a trigger)', () => {
  const CARDS: Record<string, CardSpec> = { Hero: ['Legendary Creature — Human Soldier', '', ['3', '3']], Fodder: ['Creature — Rat', '', ['1', '1']] };
  const drain: Effect[] = [{ kind: 'lose_life', who: 'target_opponent', amount: 1 }, { kind: 'gain_life', who: 'you', amount: 1 }];
  const records = { Hero: rec('Hero', [
    { kind: 'activated', costs: [{ kind: 'mana', mana: '{0}' }], effects: [{ kind: 'transform', what: { quantifier: 'this' } }], isManaAbility: false },
  ], [{ name: 'Hero Ascended', abilities: [
    { kind: 'keyword', name: 'flying' },
    { kind: 'replacement', effect: { kind: 'as_transforms', effects: [{ kind: 'emblem', who: 'you', abilities: [{ kind: 'triggered', event: { on: 'dies', what: { quantifier: 'a', types: ['creature'] } }, effects: drain }] }] } },
  ] }]) };

  it('the emblem arrives with the transformation and works from then on', () => {
    const g = live(CARDS, [['Hero', 'Fodder', 'Murder'], []], records);
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Hero')], to: 'battlefield' });
    // A double-faced card: give the made-up def its two faces.
    const def = g.t.defs.Hero;
    const faces = [{ name: 'Hero', typeLine: def.typeLine, oracleText: '', power: '3', toughness: '3' }, { name: 'Hero Ascended', typeLine: 'Legendary Creature — Angel', oracleText: '', power: '5', toughness: '5' }];
    g.t = { ...g.t, defs: { ...g.t.defs, Hero: { ...def, faces: faces as never } } };
    g.start = { ...g.start, defs: g.t.defs };
    g.put(0, 'Fodder').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Hero')[0], index: 0, pay: { self: true } });
    settle(g);
    expect(g.t.cards[g.field('Hero')[0]].faceIndex).toBe(1);
    expect(names(g, 'command')).toEqual(['Hero emblem']);
    expect(g.snap.stack.items).toHaveLength(0);
    // A creature dies: the emblem's ability triggers.
    castSelf(g, 'Murder', 0, [g.field('Fodder')[0]]);
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among[0]] : true));
    expect([g.t.players[0].life, g.t.players[1].life]).toEqual([41, 39]);
  });
});

describe('"counter target spell or ability that targets you or a creature you control"', () => {
  const CARDS: Record<string, CardSpec> = { Siren: ['Creature — Siren', 'Flying\n{U}, Sacrifice this creature: Counter target spell or ability that targets you or a creature you control.', ['1', '1']] };
  const start = () => { const g = live(CARDS, [['Shock', 'Shock', 'Bear'], ['Siren', 'Ogre']]); g.put(0, 'Bear').put(1, 'Siren', 'Ogre').act({ kind: 'start' }); return g; };
  const activate = (g: LiveTable) => g.act({ kind: 'activate', seat: 1, iid: g.field('Siren', 1)[0], index: 1, pay: { self: true } });

  it('offers only a spell aimed at you or your creature, and counters it', () => {
    const g = start();
    castSelf(g, 'Shock', 0, [g.field('Bear')[0]]); // at its own controller's creature: not one the Siren can answer
    g.act({ kind: 'pass', seat: 0 });
    expect(g.refusal({ kind: 'activate', seat: 1, iid: g.field('Siren', 1)[0], index: 1, pay: { self: true } })).toMatch(/no legal target/);
    settle(g);
    castSelf(g, 'Shock', 0, [g.field('Ogre', 1)[0]]);
    g.act({ kind: 'pass', seat: 0 });
    activate(g);
    const shock = g.snap.stack.items.find((x) => x.source.name === 'Shock')!;
    if (g.question?.kind === 'choose_objects') { expect(g.question.among).toEqual([shock.id]); g.act({ kind: 'answer', seat: 1, answer: [shock.id] }); }
    settle(g);
    expect(g.snap.overlay.damage?.[g.field('Ogre', 1)[0]] ?? 0).toBe(0);
    expect(names(g, 'graveyard', 1)).toEqual(['Siren']);
    expect(names(g, 'graveyard')).toEqual(['Shock', 'Bear', 'Shock']);
  });

  it('a spell aimed at the player counts too', () => {
    const g = start();
    castSelf(g, 'Shock', 0, [{ seat: 1 }]);
    g.act({ kind: 'pass', seat: 0 });
    activate(g);
    settle(g, (q) => (q.kind === 'choose_objects' ? [q.among[0]] : true));
    expect(g.t.players[1].life).toBe(40);
  });
});

describe('exile; its owner may play it for as long as it stays exiled; {2} more for an opponent (Soul-Partition style)', () => {
  const CARDS: Record<string, CardSpec> = { Partition: ['Instant', ''], Knight: ['Creature — Knight', '', ['2', '2'], 2, '{1}{G}'] };
  const records = { Partition: spell('Partition', [
    { kind: 'exile', what: { quantifier: 'target', noun: 'permanent', notTypes: ['land'] } },
    { kind: 'may_play', who: 'owner_of_target', what: { quantifier: 'that' }, mode: 'play', until: 'permanent', costChange: '+{2}', costChangeFor: 'opponent' },
  ]) };
  const lands = (g: LiveTable, seat: number) => g.field('Forest', seat);

  it("an opponent's permanent: they may cast it from exile later, for {2} more", () => {
    const g = live(CARDS, [['Partition'], ['Knight', 'Forest', 'Forest', 'Forest', 'Forest']], records);
    g.put(1, 'Knight', 'Forest', 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
    castSelf(g, 'Partition', 0, [g.field('Knight', 1)[0]]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Knight']);
    expect(notes(g)).not.toMatch(/by hand/);
    toTurn(g, 1);
    passUntil(g, 'main1');
    const knight = g.t.players[1].zones.exile[0];
    // Three lands don't cover {1}{G} + {2}; four do.
    g.act({ kind: 'cast', seat: 1, iid: knight, pay: { sources: lands(g, 1).map((iid) => ({ iid, index: 0 })) } });
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(4);
    settle(g);
    expect(names(g, 'battlefield', 1)).toContain('Knight');
  });

  it('your own permanent: you may cast it again at its normal cost', () => {
    const g = live(CARDS, [['Partition', 'Knight', 'Forest', 'Forest'], []], records);
    g.put(0, 'Knight', 'Forest', 'Forest').act({ kind: 'start' });
    castSelf(g, 'Partition', 0, [g.field('Knight')[0]]);
    settle(g);
    const knight = g.t.players[0].zones.exile[0];
    g.act({ kind: 'cast', seat: 0, iid: knight, pay: { sources: lands(g, 0).map((iid) => ({ iid, index: 0 })) } });
    expect(g.snap.stack.items[0].cast?.manaSpent).toBe(2);
  });
});

describe('"as this enters, choose two players"; damage to one makes the other lose that much life (Sower-style)', () => {
  const CARDS: Record<string, CardSpec> = { Sower: ['Creature — Demon', '', ['6', '6']] };
  const records = { Sower: rec('Sower', [
    { kind: 'replacement', effect: { kind: 'as_enters_choose', choice: 'player', count: 2 } },
    { kind: 'triggered', event: { on: 'dealt_damage', what: 'chosen_players' }, effects: [{ kind: 'lose_life', who: 'other_chosen_player', amount: { ref: 'that_much' } }] },
  ]) };

  it('asks for exactly two of the three players, and links them', () => {
    const g = live(CARDS, [['Sower', 'Shock', 'Shock', 'Shock'], [], []], records);
    g.act({ kind: 'start' });
    cast(g, 'Sower');
    let asked: { min: number; max: number; among: string[] } | null = null;
    settle(g, (q) => { if (q.kind === 'choose_objects' && /choose 2 players/.test(q.text)) { asked = q; return ['p1', 'p2']; } return true; });
    expect(asked).toMatchObject({ min: 2, max: 2, among: ['p0', 'p1', 'p2'] });
    expect(g.t.cards[g.field('Sower')[0]].chosen?.players).toBe('1,2');
    castSelf(g, 'Shock', 0, [{ seat: 1 }]);
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 38, 38]);
    castSelf(g, 'Shock', 0, [{ seat: 2 }]);
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([40, 36, 36]);
    // A player who wasn't chosen: nothing.
    castSelf(g, 'Shock', 0, [{ seat: 0 }]);
    settle(g);
    expect(g.t.players.map((p) => p.life)).toEqual([38, 36, 36]);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('"creatures you control with a Gizmo attached to them" as a number (attached-subtype filter)', () => {
  const CARDS: Record<string, CardSpec> = { Gizmo: ['Artifact — Gizmo Equipment', ''], Hut: ['Land', ''] };
  const fitted = { quantifier: 'each', types: ['creature'], controller: 'you', notThis: true, attachedWith: { quantifier: 'a', subtypes: ['Gizmo'] } } as const;
  const records = { Gizmo: rec('Gizmo', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'equipped', types: ['creature'] }, keywords: [], layer: '6', abilities: [
    { kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [
      { kind: 'draw', who: 'you', amount: { countOf: { ...fitted } } },
      { kind: 'move', what: { quantifier: 'up_to', types: ['land'], noun: 'card', zone: 'hand', controller: 'you', countAmount: { countOf: { ...fitted } } }, from: 'hand', to: 'battlefield', tapped: true },
    ] },
  ] } }]) };

  it('counts the other equipped creatures: draw that many, then put up to that many lands onto the battlefield tapped', () => {
    const g = live(CARDS, [['Gizmo', 'Gizmo', 'Gizmo', 'Bear', 'Ogre', 'Elf', 'Giant', 'Hut', 'Hut', 'Hut'], []], records);
    g.put(0, 'Gizmo', 'Gizmo', 'Gizmo', 'Bear', 'Ogre', 'Elf', 'Giant');
    const [g1, g2, g3] = g.field('Gizmo');
    setup(g, { type: 'attach', seat: 0, iid: g1, to: g.field('Bear')[0] }, { type: 'attach', seat: 0, iid: g2, to: g.field('Ogre')[0] }, { type: 'attach', seat: 0, iid: g3, to: g.field('Elf')[0] });
    g.act({ kind: 'start' });
    const hand = g.t.players[0].zones.hand.length;
    passUntil(g, 'declare_attackers');
    g.act({ kind: 'answer', seat: 0, answer: [g.field('Bear')[0]] });
    let max = -1;
    settle(g, (q) => { if (q.kind === 'choose_objects' && /Gizmo|Bear/.test(q.text) && q.among.some((i) => g.t.defs[g.t.cards[i].defId].name === 'Hut')) { max = q.max; return q.among.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Hut').slice(0, q.max); } return q.kind === 'choose_objects' ? [] : true; });
    // Ogre and Elf carry one each (the Bear itself doesn't count, the Giant has none): X = 2.
    expect(max).toBe(2);
    expect(g.t.players[0].zones.hand.length).toBe(hand + 2 - 2);
    expect(g.field('Hut').map((i) => g.t.cards[i].tapped)).toEqual([true, true]);
    expect(notes(g)).not.toMatch(/by hand|can't check/);
  });
});

describe('"activate only if an opponent controls more lands than you": one single opponent (Wayfarer-style)', () => {
  const CARDS: Record<string, CardSpec> = { Wayfarer: ['Creature — Human Nomad', '{W}, {T}: Search your library for a land card, reveal it, put it into your hand, then shuffle. Activate only if an opponent controls more lands than you.', ['1', '1']], Hut: ['Land', ''] };
  const start = (mine: number) => {
    const g = live(CARDS, [['Wayfarer', ...Array(mine).fill('Hut')], ['Hut', 'Hut'], ['Hut', 'Hut', 'Hut']]);
    g.put(0, 'Wayfarer', ...Array(mine).fill('Hut')).put(1, 'Hut', 'Hut').put(2, 'Hut', 'Hut', 'Hut').act({ kind: 'start' });
    return g;
  };
  const activate = (g: LiveTable) => ({ kind: 'activate' as const, seat: 0, iid: g.field('Wayfarer')[0], index: 0, pay: { self: true } });

  it('refused with as many lands as the best opponent, though the opponents have more between them', () => {
    const g = start(3);
    expect(g.refusal(activate(g))).toMatch(/only if an opponent controls more lands than you/);
  });

  it('allowed when one opponent has more', () => {
    const g = start(2);
    const before = g.t.players[0].zones.hand.length;
    g.act(activate(g));
    settle(g, (q) => (q.kind === 'search' ? q.among.slice(0, 1) : true));
    expect(g.t.players[0].zones.hand.length).toBe(before + 1);
    expect(notes(g)).not.toMatch(/by hand/);
  });
});

describe('escape (702.138): printed, and granted to the cards in your graveyard (Breach-style)', () => {
  const CARDS: Record<string, CardSpec> = {
    Breach: ['Enchantment', ''],
    Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 1, '{R}'],
    Titan: ['Creature — Giant', 'Escape—{2}{G}, Exile two other cards from your graveyard.', ['6', '6'], 4, '{2}{G}{G}'],
    Hut: ['Land', ''],
    Mountain: ['Basic Land — Mountain', '({T}: Add {R}.)'],
  };
  const records = { Breach: rec('Breach', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', noun: 'card', notTypes: ['land'], zone: 'graveyard', controller: 'you' }, keywords: ['escape'], keywordCost: 'its_mana_cost', layer: '6',
    keywordExtraCosts: [{ kind: 'exile', what: { quantifier: 'another', noun: 'card', zone: 'graveyard', controller: 'you', count: 3 } }] } }]) };
  const toYard = (g: LiveTable, ...ns: string[]) => setup(g, { type: 'move', seat: 0, iids: ns.map((n) => g.hand(n)), to: 'graveyard' });
  const yard = (g: LiveTable, n: string) => g.find(0, n, 'graveyard');
  const escape = (g: LiveTable, iid: string, lands: string[]) => ({ kind: 'cast' as const, seat: 0, iid, info: { alt: 'escape' as const }, pay: { sources: lands.map((l) => ({ iid: l, index: 0 })) } });

  it('granted: cast from the graveyard for its mana cost plus exiling three other cards; it goes back to the graveyard', () => {
    const g = live(CARDS, [['Breach', 'Zap', 'Bear', 'Elf', 'Ogre', 'Hut', 'Mountain'], []], { ...records });
    g.put(0, 'Breach');
    setup(g, { type: 'move', seat: 0, iids: [g.hand('Mountain')], to: 'battlefield' });
    toYard(g, 'Zap', 'Bear', 'Elf', 'Ogre', 'Hut');
    g.act({ kind: 'start' });
    // A land card has no escape.
    expect(g.refusal(escape(g, yard(g, 'Hut'), []))).toBeTruthy();
    g.act(escape(g, yard(g, 'Zap'), g.field('Mountain')));
    settle(g, (q) => (q.kind === 'choose_objects' && q.among.includes('p1') ? ['p1'] : q.kind === 'choose_objects' ? q.among.filter((i) => ['Bear', 'Elf', 'Ogre'].includes(g.t.defs[g.t.cards[i].defId].name)) : true));
    expect(g.t.players[1].life).toBe(37);
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Elf', 'Ogre']);
    expect(names(g, 'graveyard').sort()).toEqual(['Hut', 'Zap']);
    // Not enough other cards left to exile.
    setup(g, { type: 'tap', seat: 0, iids: g.field('Mountain'), tapped: false });
    expect(g.refusal(escape(g, yard(g, 'Zap'), g.field('Mountain')))).toMatch(/not enough cards to exile/);
  });

  it('printed escape: its own cost, from the graveyard only', () => {
    const g = live(CARDS, [['Titan', 'Bear', 'Elf', 'Forest', 'Forest', 'Forest'], []]);
    g.put(0, 'Forest', 'Forest', 'Forest');
    toYard(g, 'Titan', 'Bear', 'Elf');
    g.act({ kind: 'start' });
    g.act(escape(g, yard(g, 'Titan'), g.field('Forest')));
    expect(g.snap.stack.items[0].cast).toMatchObject({ alt: 'escape', from: 'graveyard', manaSpent: 3 });
    settle(g);
    expect(names(g, 'battlefield')).toContain('Titan');
    expect(names(g, 'exile').sort()).toEqual(['Bear', 'Elf']);
  });
});

describe("opponents' cards are exiled instead of reaching their graveyards; you may play them for life (Valgavoth-style)", () => {
  const CARDS: Record<string, CardSpec> = { Eater: ['Legendary Creature — Elder Demon', '', ['9', '9']], Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 1, '{R}'], Hut: ['Land', ''] };
  const records = { Eater: rec('Eater', [
    { kind: 'replacement', effect: { kind: 'instead', event: { on: 'put_into_graveyard', what: { quantifier: 'a', noun: 'card', owner: 'opponent', notController: 'you' }, from: 'anywhere' }, effects: [{ kind: 'exile', what: { quantifier: 'that' } }] } },
    { kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'card', exiledWith: 'this' }, zone: 'exile', mode: 'play', ownTurnOnly: true, lifeForCost: true } },
  ]) };
  const start = () => { const g = live(CARDS, [['Eater', 'Murder', 'Murder'], ['Bear', 'Zap', 'Hut']], records); g.put(0, 'Eater').put(1, 'Bear').act({ kind: 'start' }); return g; };

  it("an opponent's creature that dies is exiled (and linked to it); your own cards still go to your graveyard", () => {
    const g = start();
    castSelf(g, 'Murder', 0, [g.field('Bear', 1)[0]]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Bear']);
    expect(names(g, 'graveyard')).toEqual(['Murder']);
    expect(g.t.cards[g.t.players[1].zones.exile[0]].chosen?.exiledWith).toBe(g.field('Eater')[0]);
  });

  it('on your turn you cast it by paying life equal to its mana value; once it resolves it goes to its owner\'s graveyard, not back to exile', () => {
    const g = start();
    // The opponent discards Zap (through the engine): exiled with the Eater.
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Zap', 1)], to: 'graveyard' }] });
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Zap']);
    const zap = g.t.players[1].zones.exile[0];
    g.act({ kind: 'cast', seat: 0, iid: zap });
    settle(g, (q) => (q.kind === 'choose_objects' ? ['p1'] : true));
    expect(g.t.players.map((p) => p.life)).toEqual([39, 37]);
    expect(names(g, 'graveyard', 1)).toEqual(['Zap']);
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(notes(g)).toMatch(/paid 1 life rather than its mana cost/);
  });

  it("not on an opponent's turn", () => {
    const g = start();
    g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Zap', 1)], to: 'graveyard' }] });
    settle(g);
    const zap = g.t.players[1].zones.exile[0];
    toTurn(g, 1);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: zap })).toBeTruthy();
  });
});

describe('preparation cards (723): "enters prepared", then cast a copy of the prepare spell', () => {
  const CARDS: Record<string, CardSpec> = { Chaser: ['Creature — Human Wizard', '', ['2', '3'], 3, '{2}{U}'], Island: ['Basic Land — Island', '({T}: Add {U}.)'] };
  const records = { Chaser: rec('Chaser', [
    { kind: 'replacement', effect: { kind: 'enters_prepared' } },
    // (prowess, spelled out)
    { kind: 'triggered', event: { on: 'cast', who: 'you', what: { quantifier: 'a', notTypes: ['creature'] } }, effects: [{ kind: 'pump', what: { quantifier: 'this' }, power: 1, toughness: 1, duration: 'end_of_turn' }] },
  ], [{ name: 'Spark', abilities: [{ kind: 'spell', effects: [{ kind: 'damage', to: 'any_target', amount: 2 }] }] }]) };
  const start = () => {
    const g = live(CARDS, [['Chaser', 'Island', 'Island', 'Island', 'Island'], []], records);
    const def = g.t.defs.Chaser;
    const faces = [{ name: 'Chaser', typeLine: def.typeLine, oracleText: 'This creature enters prepared.', power: '2', toughness: '3', manaCost: '{2}{U}' }, { name: 'Spark', typeLine: 'Sorcery', oracleText: '', manaCost: '{1}{U}' }];
    g.t = { ...g.t, defs: { ...g.t.defs, Chaser: { ...def, faces: faces as never } } };
    g.start = { ...g.start, defs: g.t.defs };
    g.put(0, 'Island', 'Island', 'Island', 'Island').act({ kind: 'start' });
    return g;
  };

  it('enters prepared; the copy is cast for its own cost, counts as a spell cast, and unprepares the permanent', () => {
    const g = start();
    const [i1, i2, i3, i4] = g.field('Island');
    // The inset spell can't be cast from the card itself (723.3).
    expect(g.refusal({ kind: 'cast', seat: 0, iid: g.hand('Chaser'), info: { face: 1 } })).toMatch(/only its front face/);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Chaser'), pay: { sources: [i1, i2].map((iid) => ({ iid, index: 0 })) } });
    settle(g);
    const chaser = g.field('Chaser')[0];
    expect(g.t.cards[chaser].chosen?.prepared).toBe('1');
    g.act({ kind: 'cast', seat: 0, iid: chaser, pay: { sources: [i3, i4].map((iid) => ({ iid, index: 0 })) } });
    expect(g.question).toMatchObject({ kind: 'choose_objects' });
    g.act({ kind: 'answer', seat: 0, answer: ['p1'] });
    expect(g.stackNames()).toEqual(['Spark', 'Chaser']); // the spell, and the "noncreature spell cast" trigger above it
    expect(g.snap.stack.items[0]).toMatchObject({ kind: 'spell', copy: true, cast: { manaSpent: 2 } });
    expect(g.t.cards[chaser].chosen?.prepared ?? '').toBe('');
    settle(g);
    expect(g.t.players[1].life).toBe(38);
    expect(chars(g, chaser)).toMatchObject({ power: 3, toughness: 4 });
    // Still on the battlefield, no token, nothing in the graveyard; not prepared any more.
    expect(names(g, 'battlefield').filter((n) => n !== 'Island')).toEqual(['Chaser']);
    expect(names(g, 'graveyard')).toEqual([]);
    expect(g.refusal({ kind: 'cast', seat: 0, iid: chaser })).toBeTruthy();
  });
});
