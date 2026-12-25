/**
 * Interactions council, player 1 (IC-P1): faults found by playing the Kolodin, Tuvasa and Gods decks.
 * Made-up cards with their records given directly, or council records by card name.
 */
import { viewFor } from '@/game/view';
import { AiPlayer } from '@/rules/ai/player';
import { aiStep } from '@/rules/ai/driver';
import { parseCost } from '@/rules/engine/mana';
import records from '@/rules/data/records.json';
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import { validateFaces } from '@/rules/behaviour/validate';
import { specWords, effectWords } from '@/rules/stack/words';
import { autoPayment, sourcesFor } from '@/rules/engine/manaSources';
import { cast, chars, etb, names, nameOf, notes, offered, rec, settle, spell, table, where, type CardSpec, type LiveTable } from './liveZonesKit';

const council = Object.fromEntries(Object.values(records as unknown as Record<string, CardBehaviour>).map((r) => [r.name, r]));
const creature = { types: ['creature'] };
const diesDraw = etb([{ kind: 'draw', who: 'you', amount: 1 }] as Effect[], { event: { on: 'dies', what: { quantifier: 'this' } } } as never);
const allLose = { kind: 'grant', what: { quantifier: 'each', ...creature }, keywords: [], removeAll: true, duration: 'end_of_turn' };
const destroyAll = { kind: 'destroy', what: { quantifier: 'each', ...creature } };

const CARDS: Record<string, CardSpec> = {
  Mourner: ['Creature — Spirit', '', ['1', '1'], 1],
  Finale: ['Sorcery', '', undefined, 5],
  Verdict: ['Sorcery', '', undefined, 4],
  Gift: ['Sorcery', '', undefined, 3],
  Hush: ['Enchantment', '', undefined, 3],
  Unmute: ['Sorcery', '', undefined, 3],
  Mask: ['Enchantment — Aura', 'Enchant creature you control', undefined, 3],
  Smudge: ['Enchantment', '', undefined, 3],
  Prison: ['Sorcery', '', undefined, 3],
  Anchor: ['Enchantment', '', undefined, 2],
  Disenchant: ['Instant', 'Destroy target enchantment.', undefined, 2],
};
const RECORDS: Record<string, CardBehaviour> = {
  Mourner: rec('Mourner', [diesDraw]),
  Finale: spell('Finale', [allLose, destroyAll] as never),
  Verdict: spell('Verdict', [destroyAll] as never),
  Gift: spell('Gift', [{ kind: 'grant', what: { quantifier: 'each', ...creature }, keywords: [], abilities: [diesDraw], duration: 'end_of_turn' }, destroyAll] as never),
  Hush: rec('Hush', [{ kind: 'static', effect: { kind: 'grant_all', what: { quantifier: 'each', ...creature }, keywords: [], removeAll: true, layer: '6' } } as never]),
  Unmute: spell('Unmute', [{ kind: 'exile', what: { quantifier: 'each', types: ['enchantment'] } }, destroyAll] as never),
  Smudge: rec('Smudge', [etb([{ kind: 'unparsed', text: 'choose a creature nobody can read about' }, { kind: 'destroy', what: { quantifier: 'that' } }] as never)]),
  Prison: spell('Prison', [{ kind: 'exile', what: { quantifier: 'target', ...creature, controller: 'opponent' }, until: { leaves: { quantifier: 'target', types: ['enchantment'], controller: 'you' } } }] as never),
};
RECORDS.Mask = { ...council['Secret Invasion'], name: 'Mask' };

describe('IC-P1-02: each instruction of a spell looks back at the board the one before it left (608.2c, 603.10a)', () => {
  const start = (...mine: string[]) => {
    const g = table(CARDS, [[...mine, 'Forest', 'Forest', 'Forest'], []], RECORDS);
    g.act({ kind: 'start' });
    return g;
  };
  /** Cards drawn since the start. */
  const drawn = (g: LiveTable) => g.start.players[0].zones.library.length - g.t.players[0].zones.library.length;

  it('"creatures lose all abilities", then "destroy all creatures" in one spell: no dies trigger', () => {
    const g = start('Finale', 'Mourner'); g.put(0, 'Mourner');
    cast(g, 'Finale');
    settle(g);
    expect(names(g, 'graveyard')).toContain('Mourner');
    expect(drawn(g)).toBe(0);
  });
  it('destroying alone still triggers it', () => {
    const g = start('Verdict', 'Mourner'); g.put(0, 'Mourner');
    cast(g, 'Verdict');
    settle(g);
    expect(drawn(g)).toBe(1);
  });
  it('an ability given by the first instruction is there for the second', () => {
    const g = start('Gift', 'Bear'); g.put(0, 'Bear');
    cast(g, 'Gift');
    settle(g);
    expect(drawn(g)).toBe(1);
  });
  it('the enchantment that silenced creatures exiled first: their dies triggers are back', () => {
    const g = start('Unmute', 'Mourner', 'Hush'); g.put(0, 'Mourner', 'Hush');
    cast(g, 'Unmute');
    settle(g);
    expect(drawn(g)).toBe(1);
  });
});

describe('IC-P1-01: "that creature" is never the ability\'s own source (608.2c, 707.2)', () => {
  const start = () => {
    const g = table(CARDS, [['Mask', 'Bear', 'Disenchant', 'Forest'], ['Ogre', 'Forest']], RECORDS);
    g.put(0, 'Bear'); g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    return g;
  };
  /** Cast the Aura on the Bear and get to its trigger's question. */
  const enter = (g: LiveTable) => {
    const bear = g.field('Bear')[0];
    cast(g, 'Mask', 0, [bear]);
    for (let i = 0; i < 10 && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    return bear;
  };

  it('the enchanted creature is not offered; it becomes a copy of the exiled one, both end with the Aura', () => {
    const g = start();
    const bear = enter(g);
    expect(offered(g).map((i) => nameOf(g, i))).toEqual(['Ogre']);
    g.act({ kind: 'answer', seat: 0, answer: [offered(g)[0]] as never });
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
    expect(chars(g, bear)).toMatchObject({ power: 4, toughness: 4 });
    cast(g, 'Disenchant', 0, [g.field('Mask')[0]]);
    settle(g);
    expect(chars(g, bear)).toMatchObject({ power: 2, toughness: 2 });
    expect(where(g, 'Ogre')).toMatchObject({ zone: 'battlefield', seat: 1 });
  });
  it('nobody chosen: the enchanted creature stays what it is', () => {
    const g = start();
    const bear = enter(g);
    g.act({ kind: 'answer', seat: 0, answer: [] as never });
    settle(g);
    expect(where(g, 'Bear')).toMatchObject({ zone: 'battlefield' });
    expect(chars(g, bear)).toMatchObject({ power: 2, toughness: 2 });
    expect(names(g, 'exile', 1)).toEqual([]);
  });
  it('an unread choice: what follows from it is left by hand and said, nothing is destroyed', () => {
    const g = table(CARDS, [['Smudge', 'Bear'], []], RECORDS);
    g.put(0, 'Bear');
    g.act({ kind: 'start' });
    cast(g, 'Smudge');
    settle(g);
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Smudge']);
    expect(notes(g)).toMatch(/destroy it/);
  });
});

describe('IC-P1-06: "exile … until target enchantment you control leaves the battlefield" (610.3)', () => {
  const start = () => {
    const g = table(CARDS, [['Prison', 'Anchor', 'Disenchant', 'Forest'], ['Ogre', 'Disenchant', 'Forest']], RECORDS);
    g.put(0, 'Anchor'); g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    return g;
  };
  it('the creature comes back right as the enchantment leaves', () => {
    const g = start();
    cast(g, 'Prison', 0, [g.field('Ogre', 1)[0], g.field('Anchor')[0]]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual(['Ogre']);
    cast(g, 'Disenchant', 0, [g.field('Anchor')[0]]);
    settle(g);
    expect(names(g, 'graveyard')).toContain('Anchor');
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(where(g, 'Ogre')).toMatchObject({ zone: 'battlefield', seat: 1 });
  });
  it('the enchantment gone before it resolves: nothing is exiled', () => {
    const g = start();
    cast(g, 'Prison', 0, [g.field('Ogre', 1)[0], g.field('Anchor')[0]]);
    cast(g, 'Disenchant', 0, [g.field('Anchor')[0]]);
    settle(g);
    expect(names(g, 'exile', 1)).toEqual([]);
    expect(where(g, 'Ogre')).toMatchObject({ zone: 'battlefield' });
  });
  it('the council records say it with the new words and validate', () => {
    for (const n of ["Calix, Destiny's Hand", 'Secret Invasion', 'The World Tree', 'Karmic Justice', 'Midnight Crusader Shuttle']) {
      expect(validateFaces(council[n].faces)).toEqual([]);
      expect(JSON.stringify(council[n].faces)).not.toMatch(/unparsed/);
    }
  });
});

describe('IC-P1-03: the computer never pays with mana tied to something else through a filter (106.6, 601.2h)', () => {
  const HALL: CardSpec = ['Land', '', undefined, 0];
  const CARDS3: Record<string, CardSpec> = {
    Hall: HALL, Chief: ['Legendary Creature — Human', '', ['3', '3'], 2, '{G}{G}'], Cub: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'], Hill: ['Basic Land — Mountain', '({T}: Add {R}.)', undefined, 0],
    Signet: ['Artifact', '', undefined, 2, '{2}'], Shrine: HALL,
  };
  const legendary = [{ quantifier: 'a', noun: 'spell', supertypes: ['legendary'] }];
  const RECS: Record<string, CardBehaviour> = {
    Hall: rec('Hall', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }], effects: [{ kind: 'add_mana', produces: [], amount: 2, choice: 'any_combination', spendOn: legendary }], isManaAbility: true } as never]),
    Shrine: rec('Shrine', [{ kind: 'activated', costs: [{ kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{R}'], spendOn: legendary }], isManaAbility: true } as never]),
    Signet: rec('Signet', [{ kind: 'activated', costs: [{ kind: 'mana', mana: '{1}' }, { kind: 'tap' }], effects: [{ kind: 'add_mana', produces: ['{G}', '{G}'] }], isManaAbility: true } as never]),
  };
  const game = (hand: string, ...field: string[]) => {
    const g = table(CARDS3, [[hand, ...field], []], RECS, false);
    g.put(0, ...field);
    g.act({ kind: 'start', flow: 'auto' });
    g.act({ kind: 'pass_level', seat: 0, level: 'computer' });
    return g;
  };
  it('a spell that is not legendary is not cast with it', () => {
    const g = game('Cub', 'Hall', 'Hill', 'Hill');
    expect(new AiPlayer(0, g.behaviourOf).payFor(viewFor(g.t, 0), g.hand('Cub'))).toBeNull();
    const step = aiStep(g.t, 0, new AiPlayer(0, g.behaviourOf), g.behaviourOf);
    expect(step?.action?.kind).not.toBe('cast');
  });
  it('a legendary spell is, and it is paid in full', () => {
    const g = game('Chief', 'Hall', 'Hill');
    const step = aiStep(g.t, 0, new AiPlayer(0, g.behaviourOf), g.behaviourOf)!;
    expect(step.action).toMatchObject({ kind: 'cast', iid: g.hand('Chief') });
    g.act(step.action!);
    expect(notes(g)).not.toMatch(/by hand/);
  });
  it('mana for legendary spells does not feed a filter on the way to one', () => {
    const g = game('Chief', 'Signet', 'Shrine');
    expect(new AiPlayer(0, g.behaviourOf).payFor(viewFor(g.t, 0), g.hand('Chief'))).toBeNull();
  });
  it('the phone\'s own payment never lists it for another spell', () => {
    const g = game('Cub', 'Hall', 'Hill', 'Hill');
    const view = { table: g.t, overlay: g.snap.overlay };
    const o = { payFor: { kind: 'spell', iid: g.hand('Cub') } as never };
    expect(autoPayment(view, g.behaviourOf, 0, parseCost('{1}{G}'), {}, o)).toBeNull();
    expect(sourcesFor(view, g.behaviourOf, 0, parseCost('{1}{G}'), undefined, o).map((x) => nameOf(g, x.iid))).toEqual(['Hill', 'Hill']);
  });
});

describe('IC-P1-04: "any number of … cards" from the library is any number (701.23b)', () => {
  it.each(['any_number', 'each'])('%s: both may be taken', (quantifier) => {
    const g = table({ Seek: ['Sorcery', '', undefined, 3] }, [['Seek', 'Forest', 'Bear', 'Ogre', 'Relic'], []], { Seek: spell('Seek', [{ kind: 'search_library', who: 'you', what: { quantifier, noun: 'card', types: ['creature'] }, to: 'battlefield', upTo: true, shuffle: true }] as never) }, false);
    const ids = ['Bear', 'Ogre'].map((n) => g.hand(n));
    g.t = { ...g.t, players: g.t.players.map((p) => (p.seat === 0 ? { ...p, zones: { ...p.zones, hand: p.zones.hand.filter((i) => !ids.includes(i)), library: [...ids, ...p.zones.library] } } : p)) };
    g.start = g.t;
    g.act({ kind: 'start' });
    cast(g, 'Seek');
    settle(g, (q) => (q.kind === 'search' ? q.among.slice(0, q.max) : true));
    expect(names(g, 'battlefield').sort()).toEqual(['Bear', 'Ogre']);
  });
});

describe('IC-P1-05: wording', () => {
  it('says what is copied, where it goes and "cards" once', () => {
    const [ability] = (council['Weaver of Harmony'].faces[0].abilities as { kind: string; effects?: Effect[] }[]).filter((a) => a.kind === 'activated');
    expect(effectWords(ability.effects![0])).toMatch(/target ability you control from an enchantment source/);
    expect(effectWords({ kind: 'move', what: { quantifier: 'that' }, to: 'library_top', nthFromTop: 3 } as never)).toMatch(/third from the top/);
    const dance = JSON.stringify(council['Dance of the Manse'].faces);
    expect(dance).toMatch(/anyOf/);
    const spec = { quantifier: 'up_to_target', count: 2, noun: 'card', zone: 'graveyard', controller: 'you', anyOf: [{ types: ['artifact'] }, { types: ['enchantment'], notSubtypes: ['Aura'] }] };
    expect(specWords(spec as never)).not.toMatch(/cards cards/);
  });
});

describe('IC-P1-07: "whenever a spell or ability an opponent controls destroys a noncreature permanent you control" (701.8, 603.2)', () => {
  const start = () => {
    const g = table({ ...CARDS, Justice: ['Enchantment', '', undefined, 3], Smash: ['Instant', 'Destroy target permanent.', undefined, 2] }, [['Justice', 'Relic', 'Bear', 'Elf', 'Smash'], ['Smash', 'Forest', 'Ogre']],
      { ...RECORDS, Smash: spell('Smash', [{ kind: 'destroy', what: { quantifier: 'target', noun: 'permanent' } }] as never), Justice: { ...council['Karmic Justice'], name: 'Justice' } });
    g.put(0, 'Justice', 'Relic', 'Bear'); g.put(1, 'Forest', 'Ogre');
    g.act({ kind: 'start' });
    return g;
  };
  /** The other player destroys `what` while my spell is on the stack; the trigger's targets, or null when it didn't trigger. */
  const theirs = (g: LiveTable, what: string) => {
    cast(g, 'Elf'); g.act({ kind: 'pass', seat: 0 });
    cast(g, 'Smash', 1, [g.field(what)[0]]);
    let among: string[] | null = null;
    settle(g, (q) => { if (q.kind === 'choose_objects' && q.seat === 0) { among = q.among.map((i) => nameOf(g, i)); return [q.among[among.indexOf('Ogre')]]; } return true; });
    return among as string[] | null;
  };
  it('theirs, on a relic: one of that player\'s permanents is destroyed, and only theirs are offered', () => {
    const g = start();
    expect(theirs(g, 'Relic')?.sort()).toEqual(['Forest', 'Ogre']);
    expect(names(g, 'graveyard', 1)).toContain('Ogre');
  });
  it('it sees itself destroyed', () => {
    const g = start();
    expect(theirs(g, 'Justice')).not.toBeNull();
  });
  it('not a creature, and not my own spell', () => {
    const g = start();
    expect(theirs(g, 'Bear')).toBeNull();
    const h = start();
    cast(h, 'Smash', 0, [h.field('Relic')[0]]);
    settle(h);
    expect(names(h, 'battlefield', 1).sort()).toEqual(['Forest', 'Ogre']);
  });
});

describe('IC-P1-08: a creature made to join the attack is in combat, attacking that player, and never "attacked" (508.4)', () => {
  it('taken from the player attacked, it deals its damage to them', () => {
    const taken = [{ kind: 'gain_control', what: { quantifier: 'chosen', types: ['creature'], controller: 'defending_player' }, duration: 'end_of_turn' }, { kind: 'tap', what: { quantifier: 'that' } }, { kind: 'join_attack', what: { quantifier: 'that' }, whom: 'that_player' }];
    const g = table({ Van: ['Creature — Golem', '', ['3', '4'], 3], Eager: ['Creature — Ogre', '', ['4', '4'], 4] }, [['Van', 'Forest'], ['Eager'], []], {
      Van: rec('Van', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: taken } as never]),
      Eager: rec('Eager', [{ kind: 'triggered', event: { on: 'attacks', what: { quantifier: 'this' } }, effects: [{ kind: 'gain_life', who: 'you', amount: 7 }] } as never]),
    });
    g.put(0, 'Van'); g.put(1, 'Eager');
    g.act({ kind: 'start' });
    const van = g.field('Van')[0], eager = g.field('Eager', 1)[0];
    const life = g.t.players.map((p) => p.life);
    g.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: van, defender: 1 }] });
    settle(g, (q) => (q.kind === 'choose_objects' ? [eager] : true));
    expect(notes(g)).not.toMatch(/by hand/);
    if (g.t.step !== 'main2') { g.act({ kind: 'advance', seat: 0, until: 'main2' }); settle(g); }
    // (3 and 4 to that player; no life from "whenever this attacks".)
    expect(g.t.players.map((p, k) => p.life - life[k])).toEqual([0, -7, 0]);
  });
});
