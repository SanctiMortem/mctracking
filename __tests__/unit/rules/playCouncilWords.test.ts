/**
 * Play council (2026-12-24): questions and labels a player can act on (PC-40 to PC-44). Phrases are built from the
 * effects' data, so most of this is about the general phrase builder; made-up cards show them in real questions.
 */
import { triggerDoes } from '@/rules/engine/live';
import { withKnownAmounts } from '@/rules/engine/conditions';
import { effectsWords, effectWords, optionWords, specWords } from '@/rules/stack/words';
import type { Effect } from '@/rules/behaviour/types';
import councilRecords from '@/rules/data/records.json';
import { rec, settle, setup, table, type CardSpec, type LiveTable, type Q } from './liveZonesKit';

const THAT = { quantifier: 'that' }, THIS = { quantifier: 'this' };
const words = (e: unknown) => effectWords(e as Effect);
const all = (...es: unknown[]) => effectsWords(es as Effect[], {});

/** Settle a scenario and return every question's text. */
function questions(g: LiveTable, answer: (q: Q) => unknown = () => true): Q[] {
  const asked: Q[] = [];
  settle(g, (q) => { asked.push(q); return answer(q); });
  return asked;
}

describe('PC-40: "becomes" says what it becomes', () => {
  it('returned face down, then a land of a kind', () => {
    expect(all({ kind: 'return_from_graveyard', what: THAT, to: 'battlefield', faceDown: true }, { kind: 'becomes', what: THAT, setTypes: ['land', 'Forest'], duration: 'permanent' }))
      .toMatch(/^return it to the battlefield face down, then it becomes a Forest land/);
  });
  it('no council record ends a phrase with a bare "becomes"', () => {
    const bare: string[] = [];
    const walk = (o: unknown, name: string): void => {
      if (Array.isArray(o)) { o.forEach((x) => walk(x, name)); return; }
      if (!o || typeof o !== 'object') return;
      if ((o as { kind?: string }).kind === 'becomes') { const w = words(o); if (/becomes?$/.test(w)) bare.push(`${name}: ${w}`); }
      Object.values(o).forEach((x) => walk(x, name));
    };
    for (const r of Object.values(councilRecords as unknown as Record<string, { name: string; faces: unknown }>)) walk(r.faces, r.name);
    expect(bare).toEqual([]);
  });
});

describe('PC-41: "it" is never filled in from an earlier player\'s object', () => {
  const CARDS: Record<string, CardSpec> = { Prod: ['Enchantment', '', undefined, 2, '{1}{G}'] };
  const RECORDS = {
    // "When this enters, each player may put a +1/+1 counter on a creature they control. Goad it." (Agitator Ant's shape)
    Prod: rec('Prod', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [
      { kind: 'for_each', of: 'each_player', effects: [{ kind: 'may', who: 'that_player', effects: [
        { kind: 'choose', who: 'that_player', choice: 'object', what: { quantifier: 'chosen', types: ['creature'], controller: 'you' } },
        { kind: 'add_counters', what: THAT, counter: '+1/+1', amount: 1 }] }] }] }] as never),
  };
  it('the second player is asked about a creature of theirs, not about the first player\'s', () => {
    const g = table(CARDS, [['Prod', 'Bear', 'Elf', 'Forest'], ['Ogre', 'Relic']], RECORDS, false);
    g.put(0, 'Bear', 'Elf');
    g.put(1, 'Ogre');
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Prod'), pay: { self: true } });
    const mays = questions(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true)).filter((q) => q.kind === 'may').map((q) => q.text);
    expect(mays).toHaveLength(2);
    for (const t of mays) {
      expect(t).toMatch(/Prod — choose a creature you control, then put a \+1\/\+1 counter on it\?/);
      expect(t).not.toMatch(/Bear|Elf|Ogre/);
    }
  });
});

describe('PC-42: trigger labels say what the trigger does', () => {
  it('no bare effect names', () => {
    expect(words({ kind: 'delayed', event: { on: 'step', step: 'end_combat', whose: 'next' }, effects: [{ kind: 'bounce', what: THAT, to: 'hand' }] })).toBe("at end of combat, return it to its owner's hand");
    expect(words({ kind: 'impulse', who: 'you', from: 'you', mode: 'play', amount: 2, until: 'end_of_turn' })).toMatch(/^exile the top 2 cards of your library; you may play them this turn/);
    expect(words({ kind: 'reveal_until', who: 'you', until: { quantifier: 'a', types: ['land'], noun: 'card' }, to: 'hand', rest: 'bottom_random' })).toMatch(/^reveal cards from the top of your library until a land card comes up/);
  });
  it('a number an earlier effect of the same trigger changes stays in words', () => {
    const effects = [
      { kind: 'add_counters', what: THIS, counter: '+1/+1', amount: 1 },
      { kind: 'create_token', who: 'you', amount: { counters: '+1/+1', on: THIS }, token: { name: 'Gnome', power: '1', toughness: '1', types: ['creature', 'Gnome'] } },
    ] as unknown as Effect[];
    const said = triggerDoes(effects, (e) => JSON.parse(JSON.stringify(e).replace('{"counters":"+1/+1","on":{"quantifier":"this"}}', '0')) as Effect);
    expect(said).not.toMatch(/\b0\b/);
    expect(said).toMatch(/create X 1\/1 .*Gnome creature tokens, where X is the number of \+1\/\+1 counters on this/);
  });
  it('a multiple of a number known now is worked out', () => {
    const g = table({}, [['Bear', 'Elf'], []], {}, false);
    g.put(0, 'Bear', 'Elf');
    const e = { kind: 'draw', who: 'you', amount: { multiply: { countOf: { quantifier: 'each', types: ['creature'], controller: 'you' } }, by: 2 } } as unknown as Effect;
    expect(effectWords(withKnownAmounts(e, { table: g.t, controller: 0, sourceIid: null } as never))).toBe('draw 4 cards');
  });
});

describe('PC-43: quantities read as a sentence', () => {
  it.each([
    [{ kind: 'draw', who: 'you', amount: { ref: 'that_much' } }, 'draw that many cards'],
    [{ kind: 'create_token', who: 'you', amount: { ref: 'that_much' }, token: { name: 'Treasure', types: ['artifact', 'Treasure'] } }, 'create that many Treasure tokens'],
    [{ kind: 'pump', what: THIS, power: { multiply: { ref: 'cards_discarded_this_way' }, by: 2 }, toughness: 0, until: 'end_of_turn' }, 'this gets +X/+0, where X is twice the number of cards discarded this way'],
    [{ kind: 'add_counters', what: { quantifier: 'target', types: ['creature'] }, counter: '+1/+1', amount: { counters: '+1/+1', on: THAT } }, 'put X +1/+1 counters on target creature, where X is the number of +1/+1 counters the creature that left had'],
    [{ kind: 'move', what: { quantifier: 'up_to', count: 1, types: ['creature'], noun: 'card', zone: 'hand', controller: 'you' }, from: 'hand', to: 'battlefield' }, 'put up to one creature card from your hand onto the battlefield'],
  ])('%#', (e, said) => { expect(words(e)).toBe(said); });
  it('counts agree with their noun', () => {
    expect(specWords({ quantifier: 'up_to_target', count: 2, types: ['creature'] })).toBe('up to 2 target creatures');
    expect(specWords({ quantifier: 'any_number', subtypes: ['Elf'], controller: 'you' })).toBe('any number of Elves you control');
  });
  it('taking exactly two is not "up to 2"', () => {
    const g = table({ Peek: ['Sorcery', '', undefined, 2, '{1}{U}'] }, [['Peek', 'Bear', 'Elf', 'Ogre', 'Relic'], []], {
      Peek: rec('Peek', [{ kind: 'spell', effects: [{ kind: 'dig', who: 'you', amount: 3, take: { upTo: 2, all: true, to: 'hand' }, rest: 'bottom_any_order' }] }] as never),
    }, false);
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.hand].filter((i) => i !== g.hand('Peek')), to: 'library' });
    g.act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Peek'), pay: { self: true } });
    const dig = questions(g, (q) => (q.kind === 'dig' ? { top: q.cards.slice(0, q.max), away: q.cards.slice(q.max) } : true)).find((q) => q.kind === 'dig')!;
    expect(dig.kind === 'dig' && dig.min === dig.max ? /take 2\b/.test(dig.text) : /take up to 2\b/.test(dig.text)).toBe(true);
  });
});

describe('PC-44: a choice says which card asks and what it does', () => {
  const CARDS: Record<string, CardSpec> = {
    Bog: ['Land', '', undefined, 0],
    Banner: ['Enchantment', '', undefined, 3, '{2}{W}'],
    Scout: ['Creature — Human', '', ['1', '1'], 1, '{G}'],
    Looter: ['Creature — Human', '', ['1', '1'], 1, '{U}'],
  };
  const RECORDS = {
    Bog: rec('Bog', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [{ kind: 'bounce', what: { quantifier: 'a', types: ['land'], controller: 'you' }, to: 'hand' }] }] as never),
    Scout: rec('Scout', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [
      { kind: 'search_library', who: 'you', count: 1, what: { quantifier: 'a', noun: 'card', zone: 'library', controller: 'you', anyOf: [{ quantifier: 'a', supertypes: ['basic'], types: ['land'] }, { quantifier: 'a', named: ['Relic'] }] }, to: 'hand', shuffle: true }] }] as never),
    Looter: rec('Looter', [{ kind: 'triggered', event: { on: 'enters', what: THIS }, effects: [
      { kind: 'may', who: 'you', effects: [{ kind: 'draw', who: 'you', amount: 1 }], ifDo: [{ kind: 'discard', who: 'you', amount: 1 }], ifNot: [{ kind: 'gain_life', who: 'you', amount: 1 }] }] }] as never),
  };
  const scene = (mine: string[], field: string[]) => {
    const g = table(CARDS, [[...mine, ...field, 'Forest', 'Forest', 'Relic'], []], RECORDS, false);
    g.put(0, ...field);
    setup(g, { type: 'move', seat: 0, iids: [...g.t.players[0].zones.hand].filter((i) => !mine.includes(g.t.defs[g.t.cards[i].defId].name)), to: 'library' });
    g.act({ kind: 'start' });
    return g;
  };
  it('returning a land to hand says so, with the card', () => {
    const g = scene(['Bog'], ['Forest', 'Forest']);
    g.act({ kind: 'play_land', seat: 0, iid: g.hand('Bog') } as never);
    expect(questions(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true)).map((q) => q.text)).toContain("Gabo: Bog — return a land you control to its owner's hand");
  });
  it('a search names its card, what it looks for and where it goes', () => {
    const g = scene(['Scout'], []);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Scout'), pay: { self: true } });
    const q = questions(g, (x) => (x.kind === 'search' ? x.among.slice(0, 1) : true)).find((x) => x.kind === 'search');
    expect(q?.text).toMatch(/^Gabo: Scout — search your library for a basic land card or a card named Relic and put it into your hand$/);
  });
  it('a "you may" says what follows from each answer', () => {
    const g = scene(['Looter', 'Bear'], []);
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Looter'), pay: { self: true } });
    const asked = questions(g, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 1) : true));
    expect(asked[0].text).toBe("Gabo: Looter — draw 1 card? If you do: discard 1 card. If you don't: gain 1 life.");
    expect(asked[1].text).toBe('Gabo: Looter — discard a card');
  });
  it('two options that differ only by "face down" both say it', () => {
    const back = (faceDown?: boolean) => ({ kind: 'return_from_graveyard', what: THIS, to: 'battlefield', ...(faceDown ? { faceDown } : {}) });
    const said = optionWords(null, [[back()], [back(true)]] as never);
    expect(said[0]).toMatch(/face up$/);
    expect(said[1]).toMatch(/face down$/);
  });
  it('token labels say each word once, and "its controller may" once', () => {
    expect(words({ kind: 'create_token', who: 'you', amount: 1, token: { name: 'Elf Warrior', power: '1', toughness: '1', colors: ['green'], types: ['creature', 'Elf', 'Warrior'] } })).toBe('create a 1/1 green Elf Warrior creature token');
    expect(words({ kind: 'may', who: 'its_controller', effects: [{ kind: 'draw', who: 'its_controller', amount: 1 }] })).toBe('its controller may draw 1 card');
  });
  it('a permanent that is a copy says which card it is', () => {
    const g = scene([], ['Banner', 'Relic']);
    const copy = g.field('Relic')[0], real = g.field('Banner')[0];
    g.behaviours.Banner = rec('Banner', [{ kind: 'triggered', event: { on: 'step', step: 'main1', whose: 'your' }, effects: [{ kind: 'may', who: 'you', effects: [{ kind: 'exile', what: THIS }] }] }] as never);
    const { sourceName } = jest.requireActual('@/rules/stack/resolve') as typeof import('@/rules/stack/resolve');
    const t = { ...g.t, cards: { ...g.t.cards, [copy]: { ...g.t.cards[copy], copyOf: g.t.cards[real].defId } } };
    expect(sourceName(t, { iid: copy, oracleId: null, name: 'Banner' })).toBe('Relic (a copy of Banner)');
    expect(sourceName(t, { iid: real, oracleId: null, name: 'Banner' })).toBe('Banner');
  });
});
